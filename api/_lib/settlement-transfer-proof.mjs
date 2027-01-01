// Verify Base x402 settlement against the transaction's USDC Transfer logs.
import { SELF_CUSTODY_PAY_TO } from "./pay-to.mjs";

export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const BASE_SETTLEMENT_RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org"];

const address = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : null;
function atomic(v) {
  if (typeof v === "bigint") return v >= 0n ? v : null;
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
  if (typeof v === "string" && /^[0-9]+$/.test(v)) return BigInt(v);
  return null;
}
function topicAddress(t) {
  return typeof t === "string" && /^0x0{24}[0-9a-fA-F]{40}$/.test(t) ? ("0x" + t.slice(26)).toLowerCase() : null;
}
function nonEmpty(o) {
  return o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).length > 0;
}

export function settlementPayer(payload, verified) {
  const inner = payload && payload.payload;
  const auth = inner && nonEmpty(inner.authorization) ? inner.authorization : null;
  const permit = inner && nonEmpty(inner.permit2Authorization) ? inner.permit2Authorization : null;
  if (auth && permit) return null;
  const signed = auth || permit;
  const payer = address(signed ? signed.from : verified && verified.payer);
  if (!payer) return null;
  if (signed && verified && verified.payer != null && verified.payer !== "") {
    if (address(verified.payer) !== payer) return null;
  }
  return payer;
}

export function checkTransferReceipt(receipt, { chainId, payer, payTo, amount, tx }) {
  if (chainId !== 8453 && chainId !== "0x2105" && chainId !== 8453n) return { ok: false, state: "invalid", reason: "wrong_chain" };
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) || !Array.isArray(receipt.logs)) {
    return { ok: false, state: "unknown", reason: "receipt_unavailable" };
  }
  if (receipt.status !== "0x1") return { ok: false, state: "invalid", reason: "transaction_failed" };
  if (tx && receipt.transactionHash != null && String(receipt.transactionHash).toLowerCase() !== String(tx).toLowerCase()) {
    return { ok: false, state: "invalid", reason: "transaction_mismatch" };
  }
  const from = address(payer), to = address(payTo), value = atomic(amount);
  if (!from || !to || value === null || value <= 0n) return { ok: false, state: "invalid", reason: "invalid_payment_terms" };

  const matches = receipt.logs.filter((log) => {
    if (!log || log.removed === true || address(log.address) !== BASE_USDC.toLowerCase()) return false;
    const t = log.topics;
    if (!Array.isArray(t) || t.length !== 3 || typeof t[0] !== "string" || t[0].toLowerCase() !== TRANSFER_TOPIC) return false;
    if (typeof log.data !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(log.data)) return false;
    return topicAddress(t[1]) === from && topicAddress(t[2]) === to && BigInt(log.data) === value;
  });
  if (matches.length !== 1) {
    return { ok: false, state: "invalid", reason: matches.length === 0 ? "transfer_not_found" : "multiple_matching_transfers" };
  }
  return { ok: true, state: "verified", payer: from };
}

export async function verifyBaseSettlement({ settled, verified, payload, requirements, fetch: fetchImpl = fetch }) {
  if (!requirements || requirements.network !== "eip155:8453") return { ok: true, state: "other_rail" };
  const invalid = (reason) => ({ ok: false, state: "invalid", reason });
  if (settled.network != null && settled.network !== "" && settled.network !== "eip155:8453") return invalid("wrong_chain");
  if (address(requirements.asset) !== BASE_USDC.toLowerCase()) return invalid("wrong_token");
  if (address(requirements.payTo) !== SELF_CUSTODY_PAY_TO.toLowerCase()) return invalid("wrong_pay_to");
  const payer = settlementPayer(payload, verified);
  if (!payer) return invalid("invalid_payer");
  const tx = settled.transaction;
  if (typeof tx !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(tx)) return { ok: false, state: "unknown", reason: "transaction_unavailable" };

  let wrongChain = false;
  for (const url of BASE_SETTLEMENT_RPCS) {
    try {
      const rpc = async (method, params) => {
        const r = await fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(3000),
        });
        if (!r || r.ok === false) throw new Error("rpc_error");
        const d = await r.json();
        if (!d || d.error) throw new Error("rpc_error");
        return d.result;
      };
      const [chainId, receipt] = await Promise.all([
        rpc("eth_chainId", []),
        rpc("eth_getTransactionReceipt", [tx]),
      ]);
      if (chainId == null) continue;
      if (typeof chainId !== "string" || !/^0x[0-9a-fA-F]+$/.test(chainId) || BigInt(chainId) !== 8453n) {
        wrongChain = true;
        continue;
      }
      const result = checkTransferReceipt(receipt, {
        chainId: 8453, payer, payTo: SELF_CUSTODY_PAY_TO, amount: requirements.amount, tx,
      });
      if (result.state !== "unknown") return result;
    } catch {
      // Try the next Base RPC.
    }
  }
  return wrongChain ? invalid("wrong_chain") : { ok: false, state: "unknown", reason: "receipt_unavailable" };
}

// Fail closed after settlement has started: if the RPC or receipt check cannot
// complete (or the receipt does not prove payment), return 503 charged:"unknown".
// Deliver no paid content and never issue a new 402, which could cause a second payment.
export function sendSettlementProofError(res, proof, settled) {
  res.setHeader("Retry-After", "60");
  return res.status(503).json({
    x402Version: 2,
    error: "Settlement could not be verified",
    code: proof.state === "unknown" ? "settlement_unknown" : "settlement_verification_failed",
    charged: "unknown",
    retry_after: 60,
    note: "do not re-sign or pay again: settlement may already have happened; check the transaction later",
    transaction: typeof settled.transaction === "string" ? settled.transaction : null,
    detail: proof.reason,
  });
}

// Convert a decimal USDC amount to atomic bounds; used by the public lookup tools.
export function usdcDecimalBounds(v, mode = "ceil") {
  let s = String(v).trim();
  let m = s.match(/^(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!m || (!m[1] && !m[2])) return null;
  const digits = (m[1] || "") + (m[2] || "");
  const scale = (m[2] || "").length - Number(m[3] || 0);
  if (Math.abs(scale) > 400) return null;
  let n = BigInt(digits);
  const shift = 6 - scale;
  if (shift >= 0) return n * (10n ** BigInt(shift));
  const d = 10n ** BigInt(-shift);
  const q = n / d, rem = n % d;
  if (!rem) return q;
  if (mode === "exact") return null;
  return q + 1n;
}

export function decodeBaseUsdcTransfers(logs) {
  const out = [];
  for (const log of Array.isArray(logs) ? logs : []) {
    if (!log || log.removed === true || address(log.address) !== BASE_USDC.toLowerCase()) continue;
    const t = log.topics;
    if (!Array.isArray(t) || t.length !== 3 || typeof t[0] !== "string" || t[0].toLowerCase() !== TRANSFER_TOPIC) continue;
    const from = topicAddress(t[1]), to = topicAddress(t[2]);
    if (!from || !to || typeof log.data !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(log.data)) continue;
    out.push({ log, from, to, value: BigInt(log.data) });
  }
  return out;
}

export async function readBaseChainReceipt(urls, tx, fetchImpl = fetch, headers = {}) {
  let last = null;
  for (const url of urls) {
    try {
      const call = async (method, params) => {
        const r = await fetchImpl(url, {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(5000),
        });
        if (!r.ok) throw new Error("rpc http error");
        const d = await r.json();
        if (d.error) throw new Error(d.error.message || "rpc error");
        return d.result;
      };
      const chain = await call("eth_chainId", []);
      if (typeof chain !== "string" || !/^0x[0-9a-fA-F]+$/.test(chain)) throw new Error("rpc chain unavailable");
      if (BigInt(chain) !== 8453n) return { wrongChain: true, receipt: null };
      const receipt = await call("eth_getTransactionReceipt", [tx]);
      return { wrongChain: false, receipt };
    } catch (e) { last = e; }
  }
  throw last || new Error("all rpcs failed");
}
