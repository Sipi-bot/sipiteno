// Verify Base x402 settlement against the transaction's USDC Transfer logs.
import { configuredPayTo } from "./pay-to.mjs";
import { getBillingStore, billingStoreKind, pingBillingStore, reserveBillingEvent, releaseBillingEvent, markBillingEventDelivered } from "./billing-store.mjs";
import { sanitizeInnerPaymentPayload, innerSchemeForRequirements } from "./x402-inner-payload.mjs";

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

// x402 exact EVM: EIP-3009 payer is authorization.from.
// Permit2 payer (the token owner) is permit2Authorization.from.
// Use the same sanitizer that builds the payload forwarded to the facilitator.
export function settlementPayer(payload, verified, requirements) {
  const original = payload && payload.payload;
  const inner = original && typeof original === "object" && !Array.isArray(original) ? original : null;
  const auth = inner && sanitizeInnerPaymentPayload({ authorization: inner.authorization }, "eip3009");
  const permit = inner && sanitizeInnerPaymentPayload({ permit2Authorization: inner.permit2Authorization }, "permit2");
  if (auth && auth.authorization && permit && permit.permit2Authorization) return null;

  const forwarded = sanitizeInnerPaymentPayload(
    inner,
    requirements ? innerSchemeForRequirements(requirements) : "either",
  );
  const signed = forwarded && (forwarded.authorization || forwarded.permit2Authorization);
  // A supplied but discarded authorization must not fall back to the facilitator's payer.
  if (!signed && inner && (nonEmpty(inner.authorization) || nonEmpty(inner.permit2Authorization))) return null;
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

// Facilitators may report the settlement transaction under any of these fields.
export function settlementTransaction(settled) {
  if (!settled || typeof settled !== "object") return null;
  for (const value of [settled.transaction, settled.txHash, settled.transaction_hash]) {
    if (value) return value;
  }
  return null;
}

// Must match the paid functions in vercel.json.
export const PAID_FUNCTION_MAX_DURATION = 30;
const RECEIPT_POLL_MS = 7000;
const RECEIPT_BACKOFF_MS = [250, 500, 1000, 1500, 2000];
const REPLAY_BUDGET_MS = 1200;
const LOG_RESERVE_MS = 1800;

async function within(fn, ms) {
  if (ms <= 0) throw new Error("settlement_timeout");
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => fn(controller.signal)),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("settlement_timeout"));
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms) => new Promise((resolve) => {
  setTimeout(function finishSettlementReceiptWait() { resolve(); }, ms);
});
const isBase = (network) => network === "eip155:8453" || network === "base";
const notFound = (error) => /not[ _-]?found|unknown transaction/i.test(String(error && (error.message || error) || ""));

// Logging must not prevent the post-settlement 503 from being sent.
export async function recordSettlementProofFailure(fn, startedAt = Date.now()) {
  const remaining = startedAt + PAID_FUNCTION_MAX_DURATION * 1000 - Date.now() - 200;
  try {
    await within(fn, Math.min(1500, remaining));
  } catch {
    // Best-effort logging.
  }
}


// Any Vercel deployment (production or preview) must have a complete replay store
// before a Base payment is verified or settled. A partial SOS config is not a store:
// billingStoreKind is set only when all three SOS vars are present, or a KV/Upstash pair is.
export function replayStoreRequired(env = process.env) {
  const vercel = env && env.VERCEL_ENV;
  if (vercel === "production" || vercel === "preview") return true;
  // Only an explicit local/dev environment may fail open.
  if (vercel === "development" || vercel === "local" || vercel === "test") return false;
  // On Vercel, an unset or custom VERCEL_ENV still requires the replay store.
  if (env && (env.VERCEL === "1" || env.VERCEL === 1 || env.VERCEL === true)) return true;
  return false;
}

const REPLAY_HEALTH_TIMEOUT_MS = 1500;

// No cache: every paid request checks the store before the facilitator is called.
// A cached success would let a payment settle after the store went down.
function abortingFetch(fetchImpl, signal) {
  const base = fetchImpl || globalThis.fetch;
  return (url, init = {}) => {
    const parts = [signal, init && init.signal].filter(Boolean);
    const combined = parts.length > 1 && typeof AbortSignal.any === "function" ? AbortSignal.any(parts) : parts[0];
    return base(url, { ...(init || {}), signal: combined });
  };
}

export async function replayStoreUnavailable(env = process.env, fetchImpl = fetch) {
  if (!replayStoreRequired(env)) return false;
  if (billingStoreKind(env) === null) return true;
  try {
    const ok = await within((signal) => pingBillingStore(env, abortingFetch(fetchImpl === globalThis.fetch ? undefined : fetchImpl, signal), signal), REPLAY_HEALTH_TIMEOUT_MS);
    if (ok === true) return false;
    console.error("[replay-store] health check failed: unexpected response");
    return true;
  } catch (error) {
    const code = error && typeof error.code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(error.code) ? error.code
      : error && error.message === "settlement_timeout" ? "timeout" : "error";
    console.error("[replay-store] health check failed: " + code);
    return true;
  }
}


const RESERVE_TIMEOUT_MS = 1500;

function reservationIdentity(payload, requirements) {
  const network = String((requirements && requirements.network) || (payload && payload.network) || "");
  const inner = payload && payload.payload && typeof payload.payload === "object" ? payload.payload : null;
  const forwarded = sanitizeInnerPaymentPayload(inner, requirements ? innerSchemeForRequirements(requirements) : "either");
  const signed = forwarded && (forwarded.authorization || forwarded.permit2Authorization);
  if (!signed) return null;
  const payer = address(signed.from);
  if (!payer) return null;
  const nonce = signed.nonce != null && String(signed.nonce) !== "" ? String(signed.nonce).toLowerCase() : null;
  const sig = forwarded.signature ? String(forwarded.signature).toLowerCase() : null;
  const id = nonce || sig;
  if (!id) return null;
  return "x402:reserve:" + network + ":" + payer + ":" + id;
}

// Reserve the signed payment before verify/settle. The insert is the lock.
// A failed write returns unavailable and the caller must not settle.
// An existing row is a replay.
export async function reserveReplaySlot({ payload, requirements, env = process.env, fetch: fetchImpl = fetch }) {
  const storeConfigured = billingStoreKind(env) !== null;
  if (!replayStoreRequired(env) && !storeConfigured) return { state: "skipped" };
  if (!storeConfigured) return { state: "unavailable" };
  const key = reservationIdentity(payload, requirements);
  if (!key) return { state: "unavailable", reason: "reservation_key_unavailable" };
  try {
    const inserted = await within((signal) => reserveBillingEvent(env, key, abortingFetch(fetchImpl === globalThis.fetch ? undefined : fetchImpl, signal), signal), RESERVE_TIMEOUT_MS);
    if (inserted === true) return { state: "reserved", key, held: true };
    if (inserted === false) return { state: "already_used", key };
    return { state: "unavailable" };
  } catch (error) {
    const code = error && typeof error.code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(error.code) ? error.code
      : error && error.message === "settlement_timeout" ? "timeout" : "error";
    console.error("[replay-store] reserve failed: " + code);
    return { state: "unavailable" };
  }
}

export async function releaseReplaySlot(reservation, env = process.env, fetchImpl = fetch) {
  if (!reservation || reservation.state !== "reserved" || !reservation.key) return;
  try {
    await within((signal) => releaseBillingEvent(env, reservation.key, abortingFetch(fetchImpl === globalThis.fetch ? undefined : fetchImpl, signal), signal), RESERVE_TIMEOUT_MS);
    reservation.state = "released";
  } catch {
    console.error("[replay-store] reservation release failed");
  }
}

export async function markReplayDelivered(reservation, env = process.env, fetchImpl = fetch) {
  if (!reservation || reservation.state !== "reserved" || !reservation.key) return;
  try {
    await within((signal) => markBillingEventDelivered(env, reservation.key, abortingFetch(fetchImpl === globalThis.fetch ? undefined : fetchImpl, signal), signal), RESERVE_TIMEOUT_MS);
  } catch {
    // The reservation already exists. Deliver the paid content and log for reconciliation.
    console.error("[replay-store] delivered mark failed after verified settle; content delivered");
  }
}

export function sendReplayAlreadyUsed(res) {
  res.setHeader("Retry-After", "60");
  return res.status(503).json({
    x402Version: 2,
    error: "Settlement replay store rejected this payment",
    code: "transaction_already_used",
    charged: false,
    retry_after: 60,
    note: "no payment was taken",
    detail: "transaction_already_used",
  });
}

export function sendReplayStoreUnavailable(res) {
  res.setHeader("Retry-After", "60");
  return res.status(503).json({
    x402Version: 2,
    error: "Settlement replay store is unavailable",
    code: "replay_store_unavailable",
    charged: false,
    retry_after: 60,
    note: "no payment was taken",
    detail: "replay_store_unavailable",
  });
}

export async function verifyBaseSettlement({
  settled, verified, payload, requirements, fetch: fetchImpl = fetch,
  env = process.env, startedAt = Date.now(), reservation = null,
}) {
  // BSC and Celo remain on their existing facilitator-only behavior.
  if (!requirements || !isBase(requirements.network)) return { ok: true, state: "other_rail" };
  const invalid = (reason) => ({ ok: false, state: "invalid", reason });
  const unknown = (reason) => ({ ok: false, state: "unknown", reason });
  if (settled.network != null && settled.network !== "" && !isBase(settled.network)) return invalid("wrong_chain");
  if (address(requirements.asset) !== BASE_USDC.toLowerCase()) return invalid("wrong_token");
  // Same source as the 402 challenge: SIPI_X402_PAY_TO_WALLET.
  const payTo = configuredPayTo(env);
  if (!address(payTo) || address(requirements.payTo) !== address(payTo)) return invalid("wrong_pay_to");
  const payer = settlementPayer(payload, verified, requirements);
  if (!payer) return invalid("invalid_payer");
  const tx = settlementTransaction(settled);
  if (typeof tx !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(tx)) return unknown("transaction_unavailable");

  const functionEnd = startedAt + PAID_FUNCTION_MAX_DURATION * 1000;
  const pollStart = Date.now();
  const deadline = Math.min(pollStart + RECEIPT_POLL_MS, functionEnd - LOG_RESERVE_MS - REPLAY_BUDGET_MS);

  async function claim(result) {
    // Atomically claim the transaction before authorizing delivery.
    let store;
    try {
      store = getBillingStore(env, { fetch: fetchImpl, postgresFetch: fetchImpl === globalThis.fetch ? undefined : fetchImpl });
      if (!store) {
        // Production must not deliver the same settlement twice when replay tracking is unavailable.
        if (replayStoreRequired(env)) return unknown("replay_store_unavailable");
        return result; // Local and test environments may run without a persistent store.
      }
      const key = "x402:settlement:8453:" + tx.toLowerCase();
      const remaining = Math.min(REPLAY_BUDGET_MS, functionEnd - LOG_RESERVE_MS - Date.now());
      const claimed = await within(() => store.rememberEvent(key), remaining);
      if (claimed === true) return result;
      return invalid("transaction_already_used");
    } catch {
      // The nonce was reserved before settle. A store error here must not withhold paid content.
      if (reservation && reservation.held) {
        console.error("[replay-store] post-settle tx claim failed; delivering reserved settlement");
        return result;
      }
      return unknown("replay_store_unavailable");
    }
  }

  for (let attempt = 0; Date.now() < deadline; attempt++) {
    let wrongChain = false;
    let pending = false;
    for (const url of BASE_SETTLEMENT_RPCS) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      try {
        const { chainId, receipt } = await within(async (signal) => {
          const rpc = async (method, params) => {
            const r = await fetchImpl(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
              signal,
            });
            if (method === "eth_getTransactionReceipt" && r && r.status === 404) return null;
            if (!r || r.ok === false) throw new Error("rpc_error");
            const d = await r.json();
            if (method === "eth_getTransactionReceipt" && d && d.error && notFound(d.error)) return null;
            if (!d || d.error) throw new Error("rpc_error");
            return d.result;
          };
          const pendingChain = rpc("eth_chainId", []);
          const pendingReceipt = rpc("eth_getTransactionReceipt", [tx]);
          const [chainId, receipt] = await Promise.all([pendingChain, pendingReceipt]);
          return { chainId, receipt };
        }, Math.min(3000, remaining));
        if (Date.now() >= deadline) break;
        if (chainId == null) continue;
        if (typeof chainId !== "string" || !/^0x[0-9a-fA-F]+$/.test(chainId) || BigInt(chainId) !== 8453n) {
          wrongChain = true;
          continue;
        }
        if (receipt == null) {
          pending = true;
          continue;
        }
        const result = checkTransferReceipt(receipt, {
          chainId: 8453, payer, payTo, amount: requirements.amount, tx,
        });
        // A mined receipt is final, including a reverted transaction.
        if (result.ok) return await claim(result);
        if (result.state !== "unknown") return result;
      } catch {
        // Try the next Base RPC.
      }
    }
    if (!pending) return wrongChain ? invalid("wrong_chain") : unknown("receipt_unavailable");
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    let delay = RECEIPT_BACKOFF_MS[Math.min(attempt, RECEIPT_BACKOFF_MS.length - 1)];
    if (delay >= remaining) {
      // Make one final check shortly before the deadline.
      if (remaining <= 250) {
        await sleep(remaining);
        break;
      }
      delay = remaining - 250;
    }
    await sleep(delay);
  }
  return unknown("receipt_unavailable");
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
    transaction: typeof settlementTransaction(settled) === "string" ? settlementTransaction(settled) : null,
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
