// Payment Proof: per-call verification that a claimed Base payment actually happened.
// Give a tx hash plus the expected payee (and optionally a minimum amount); the tool reads
// the receipt via PublicNode, decodes the USDC Transfer logs and returns a verified flag
// with the matching transfer record. Agents use it to prove payment to counterparties.
// Charged when the receipt resolves; not_found and unparseable hashes cost nothing.

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org", "https://base-mainnet.public.blastapi.io"];
async function rpc(method, params) {
  let last = null;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const d = await r.json();
      if (d.error) throw new Error(d.error.message || "rpc_error");
      return d.result;
    } catch (e) { last = e; }
  }
  throw last || new Error("all_rpcs_failed");
}
function norm(a) {
  try { return getAddress(a).toLowerCase(); } catch { return null; }
}
import { getAddress } from "viem";
import { decodeBaseUsdcTransfers, readBaseChainReceipt, usdcDecimalBounds } from "../settlement-transfer-proof.mjs";

export const paymentProofTool = {
  slug: "payment-proof",
  path: "/api/x402/payment-proof",
  priceAtomic: 4000,
  priceLabel: "0.004",
  serviceName: "Sipiteno Payment Proof",
  tags: ["payment", "proof", "verification", "usdc", "trust", "agents"],
  description:
    "Use when a counterparty says 'I paid' and you need a yes/no from Base before you deliver. Per-call verification that a claimed Base payment actually happened: pass the tx hash and the expected payee (plus an optional minimum USDC amount), and get a verified true/false with the decoded transfer record - sender, recipient, amount, block and timestamp. Charged when the receipt resolves; unknown tx hashes cost nothing. $0.004 USDC on Base. Free preview at /api/x402/payment-proof-preview.",
  params: {
    tx_hash: { description: "0x transaction hash of the claimed payment on Base" },
    payee: { description: "0x address the payment should have gone to" },
    min_amount: { description: "Optional minimum USDC amount to assert, e.g. 25" },
  },
  required: ["tx_hash", "payee"],
  exampleQuery: { tx_hash: "0x4d1660a82c2b24820b95c5f5b75d33fcad6ee268a80cd50f9a3db0116b532461", payee: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2", min_amount: "0.002" },
  outputSchema: {
    type: "object",
    properties: { verified: { type: "boolean" }, amount: { type: "number" }, "tx_hash": { "type": "string" }, "tx_status": { "type": "string" }, "block": { "type": "number" }, "timestamp": { "type": "string" }, "payee_expected": { "type": "string" }, "min_amount": { "type": "number" }, "matched_transfer": { "type": ["object", "null"] }, "usdc_transfers": { "type": "array" }, "note": { "type": "string" }, "source": { "type": "string" } },
    required: ["verified"],
  },
  outputExample: {
      "verified": true,
      "tx_hash": "0x4d1660a82c2b24820b95c5f5b75d33fcad6ee268a80cd50f9a3db0116b532461",
      "tx_status": "success",
      "block": 69984269,
      "timestamp": "2026-12-13T18:40:29.000Z",
      "payee_expected": "0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2",
      "min_amount": 0.002,
      "matched_transfer": {
        "from": "0x171d8021b98c53dcbb3c9c30cbbbeb1b01850fca",
        "to": "0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2",
        "amount": 0.002
      },
      "usdc_transfers": [
        {
          "from": "0x171d8021b98c53dcbb3c9c30cbbbeb1b01850fca",
          "to": "0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2",
          "amount": 0.002
        }
      ],
      "note": "A USDC transfer to the expected payee satisfied the assertion. Charged.",
      "source": "Base receipt decoded via PublicNode (keyless)"
    },
  validate(q) {
    const tx = String(q?.tx_hash ?? "").trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return { ok: false, error: "invalid_tx_hash", hint: "0x transaction hash of the Base payment" };
    const payee = norm(String(q?.payee ?? "").trim());
    if (!payee) return { ok: false, error: "invalid_payee", hint: "0x address the payment should have gone to" };
    let min = null;
    if (q?.min_amount !== undefined && String(q.min_amount).trim() !== "") {
      min = Number(String(q.min_amount).trim());
      if (!isFinite(min) || min <= 0 || min > 1e9) return { ok: false, error: "invalid_min_amount", hint: "positive USDC amount, e.g. 25" };
    }
    return { ok: true, value: { tx, payee, min, min_decimal: min === null ? null : String(q.min_amount).trim() } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    let receipt, block = null;
    try {
      const chainRead = await readBaseChainReceipt(RPCS, v.tx, fetch);
      receipt = chainRead.receipt;
      if (chainRead.wrongChain) return { ok: false, status: 502, error: "wrong_chain", note: "no payment was taken" };
      if (!receipt) return { ok: false, status: 404, error: "tx_not_found", note: "no payment was taken", hint: "is this a Base tx? wait a few seconds for confirmations" };
      block = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false]).catch(() => null);
    } catch (e) {
      return { ok: false, status: 502, error: "rpc_unreachable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    const transfers = [];
    const matches = [];
    const minimum = v.min === null ? null : usdcDecimalBounds(v.min_decimal ?? v.min, "ceil");
    for (const t of decodeBaseUsdcTransfers(receipt.logs)) {
      const transfer = { from: t.from, to: t.to, amount: Number(t.value) / 1e6 };
      transfers.push(transfer);
      const amtOk = v.min === null || (minimum !== null && t.value >= minimum);
      if (t.to === v.payee.toLowerCase() && amtOk) matches.push(transfer);
    }
    const verified = receipt.status === "0x1" && matches.length === 1;
    const match = verified ? matches[0] : null;
    const ts = block ? new Date(Number(BigInt(block.timestamp)) * 1000).toISOString() : null;
    return {
      ok: true,
      result: {
        verified,
        tx_hash: v.tx,
        tx_status: receipt.status === "0x1" ? "success" : "failed",
        block: Number(BigInt(receipt.blockNumber)),
        timestamp: ts,
        payee_expected: v.payee,
        min_amount: v.min,
        matched_transfer: match,
        usdc_transfers: transfers,
        note: verified
          ? "A USDC transfer to the expected payee satisfied the assertion. Charged."
          : "The receipt resolved but no USDC transfer to the expected payee satisfied the assertion. Charged - the verification itself is the product.",
        source: "Base receipt decoded via PublicNode (keyless)",
      },
    };
  },
};
