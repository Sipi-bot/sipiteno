// x402-settle-verify: buyer guarantee. tx-audit decodes what a tx did; this
// ASSERTS what a settlement was supposed to do. Send a tx hash, the payTo
// you expected, and the minimum amount you expected to pay, and I decode
// the on-chain USDC Transfer and answer: settled-exactly, underpaid,
// overpaid, wrong-recipient, not-found/pending/reverted. Refund-dispute
// evidence in one call. Charged $0.005 when the verdict resolves.

import { parsePublicUrl } from "./net.mjs";

const RPC = "https://base-rpc.publicnode.com";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function rpc(method, params, _f) {
  const res = await (_f || fetch)(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}

export const settleVerifyTool = {
  slug: "x402-settle-verify",
  path: "/api/x402/x402-settle-verify",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Settle Verify",
  tags: ["x402", "settlement", "verify", "dispute", "usdc"],
  description:
    "Did that x402 payment settle exactly as promised? Send a Base tx hash plus the payTo address and minimum amount you expected, and I decode the on-chain USDC Transfer and answer: settled-exactly, underpaid, overpaid, wrong-recipient, or not-found/pending/reverted. Refund-dispute evidence in one call. Charged when the verdict resolves. $0.005 USDC on Base. Preview at /api/x402/x402-settle-verify-preview.",
  params: {
    tx: { description: "Base transaction hash of the settlement" },
    payto: { description: "Address you expected to receive the payment" },
    min_amount: { description: "Minimum expected amount in USDC (e.g. 0.003)" },
  },
  required: ["tx", "payto", "min_amount"],
  exampleQuery: { tx: "0xbcf8671f2618ff5a2c2f7c5bc456c2e232094205211c252f73f7d18ccf2ed86a", payto: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", min_amount: "0.003" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, amount: { type: "number" }, to: { type: "string" }, "tx": { "type": "string" }, "expected_payto": { "type": "string" }, "expected_min": { "type": "number" }, "from": { "type": "string" }, "block_time": { "type": "string" } },
    required: ["verdict", "amount", "to"],
  },
  outputExample: {
      "tx": "0xbcf8671f2618ff5a2c2f7c5bc456c2e232094205211c252f73f7d18ccf2ed86a",
      "expected_payto": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
      "expected_min": 0.003,
      "amount": 10,
      "to": "0x28aebe972f79e1e8ad7fc3ea9733f3bb9477c588",
      "from": "0x54f1da66584ecafe93ae0b8eb9f780cdc39773f4",
      "block_time": "2026-12-13T20:07:52Z",
      "verdict": "wrong-recipient: 10 USDC went to 0x28aebe972f79e1e8ad7fc3ea9733f3bb9477c588 but you expected 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85"
    },
  validate(q) {
    const tx = String(q?.tx || "").trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return { ok: false, error: "invalid_tx_hash", hint: "64-hex 0x transaction hash" };
    const payto = String(q?.payto || "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(payto)) return { ok: false, error: "invalid_payto", hint: "40-hex 0x address" };
    const amt = Number(String(q?.min_amount || "").trim());
    if (!Number.isFinite(amt) || amt <= 0) return { ok: false, error: "invalid_min_amount", hint: "positive USDC number, e.g. 0.003" };
    return { ok: true, value: { tx, payto, min_amount: amt } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    let receipt, block, ts = null;
    try {
      receipt = await rpc("eth_getTransactionReceipt", [v.tx], _f);
    } catch (e) {
      return { ok: true, result: { tx: v.tx, verdict: "rpc error: could not reach Base node (" + String(e && e.message || e).slice(0, 40) + ") - retry shortly" } };
    }
    if (!receipt) {
      return { ok: true, result: { tx: v.tx, verdict: "not-found: no receipt yet - the tx may be pending, wrong, or on another chain" } };
    }
    const status = receipt.status === "0x1" ? 1 : 0;
    if (!status) {
      return { ok: true, result: { tx: v.tx, verdict: "reverted: the tx failed on-chain - no payment was made" } };
    }
    try {
      block = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false], _f);
      if (block && block.timestamp) ts = new Date(parseInt(block.timestamp, 16) * 1000).toISOString().replace(".000Z", "Z");
    } catch {}
    let transfer = null;
    for (const log of receipt.logs || []) {
      if (log.topics && log.topics[0] === TRANSFER_TOPIC && log.topics.length >= 3) { transfer = log; break; }
    }
    if (!transfer) {
      return { ok: true, result: { tx: v.tx, verdict: "no-usdc-transfer: the tx succeeded but contains no USDC Transfer - not an x402 settlement" } };
    }
    const amount = parseInt(transfer.data, 16) / 1e6;
    const to = "0x" + transfer.topics[2].slice(26);
    const from = "0x" + transfer.topics[1].slice(26);
    const expected = v.payto.toLowerCase();
    const actual = to.toLowerCase();
    let verdict;
    if (actual !== expected) verdict = "wrong-recipient: " + amount + " USDC went to " + to + " but you expected " + v.payto;
    else if (amount < v.min_amount) verdict = "underpaid: only " + amount + " USDC arrived but you expected at least " + v.min_amount + " to " + v.payto + (ts ? " at " + ts : "");
    else if (amount > v.min_amount) verdict = "overpaid: " + amount + " USDC arrived to " + v.payto + " (expected at least " + v.min_amount + ")" + (ts ? " at " + ts : "");
    else verdict = "settled-exactly: " + amount + " USDC went to " + v.payto + " as expected" + (ts ? " at " + ts : "");
    return { ok: true, result: { tx: v.tx, expected_payto: v.payto, expected_min: v.min_amount, amount, to, from, block_time: ts, verdict } };
  },
};
