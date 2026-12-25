// x402-tx-audit: bulk settlement auditor. Payment Proof decodes one
// transaction; this takes up to 10 settlement tx hashes in ONE paid call,
// decodes each USDC Transfer on Base (amount, from, to, block time), and
// returns the total spent. Agents use it to audit their x402 spending across
// sellers in a single call. Charged $0.01 when the audit resolves.

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const RPC = "https://base-rpc.publicnode.com";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function rpc(method, params) {
  const res = await fetch(RPC, { signal: AbortSignal.timeout(5000),
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}

function parseTxHash(raw) {
  const h = String(raw || "").trim();
  return /^0x[0-9a-fA-F]{64}$/.test(h) ? h : null;
}

async function decodeTx(hash, { eth_getTransactionReceipt: getReceipt, eth_getBlockByNumber: getBlock } = {}) {
  const _getReceipt = getReceipt || ((h) => rpc("eth_getTransactionReceipt", [h]));
  const _getBlock = getBlock || ((n) => rpc("eth_getBlockByNumber", [n, false]));
  const row = { tx: hash, ok: false, usdc_transfer: false, amount: null, from: null, to: null, block_time: null, note: "" };
  let receipt = null;
  try {
    receipt = await _getReceipt(hash);
  } catch (e) {
    row.note = "rpc error: " + String(e).slice(0, 60);
    return row;
  }
  if (!receipt) { row.note = "not found or pending"; return row; }
  row.ok = true;
  if (Number(receipt.status) === 0) { row.note = "reverted"; return row; }
  const logs = receipt.logs || [];
  for (const log of logs) {
    if (String(log.address).toLowerCase() !== USDC.toLowerCase()) continue;
    if (!log.topics || log.topics[0] !== TRANSFER_TOPIC || log.topics.length < 3) continue;
    const to = "0x" + log.topics[2].slice(26);
    const from = "0x" + log.topics[1].slice(26);
    const amount = parseInt(log.data, 16) / 1e6;
    row.usdc_transfer = true;
    row.amount = amount;
    row.from = from;
    row.to = to;
    try {
      const block = await _getBlock(receipt.blockNumber);
      if (block && block.timestamp) row.block_time = new Date(Number(block.timestamp) * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
    } catch {}
    break;
  }
  if (!row.usdc_transfer) row.note = "no USDC transfer in receipt";
  return row;
}

export const txAuditTool = {
  slug: "x402-tx-audit",
  path: "/api/x402/x402-tx-audit",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno x402 Tx Audit",
  tags: ["x402", "audit", "transactions", "usdc", "base"],
  description:
    "x402 tx audit: Where did your agent money go? Send up to 10 Base transaction hashes (comma-separated) and I decode each settlement's USDC Transfer in ONE paid call: amount in USDC, sender, receiver, block time, reverted/not-found status - plus your total across the batch. Charged when the audit resolves. $0.01 USDC on Base. Preview at /api/x402/x402-tx-audit-preview.",
  params: {
    txs: { description: "Comma-separated Base tx hashes, max 10" },
  },
  required: ["txs"],
  paramAliases: { tx: "txs" },
  exampleQuery: { txs: "0xbcf8671f2618ff5a2c2f7c5bc456c2e232094205211c252f73f7d18ccf2ed86a,0xe496a3db05268a5b97e7b6e9f6bc4c7e15f2182ca9160a4071cd3050385ebc39" },
  outputSchema: {
    type: "object",
    properties: { transactions: { type: "array" }, total_usdc: { type: "number" }, "decoded": { "type": "number" }, "verdict": { "type": "string" } },
    required: ["transactions", "total_usdc"],
  },
  outputExample: {
      "transactions": [
        {
          "tx": "0xbcf8671f2618ff5a2c2f7c5bc456c2e232094205211c252f73f7d18ccf2ed86a",
          "ok": true,
          "usdc_transfer": true,
          "amount": 10,
          "from": "0x54f1da66584ecafe93ae0b8eb9f780cdc39773f4",
          "to": "0x28aebe972f79e1e8ad7fc3ea9733f3bb9477c588",
          "block_time": "2026-12-13 20:07 UTC",
          "note": ""
        },
        {
          "tx": "0xe496a3db05268a5b97e7b6e9f6bc4c7e15f2182ca9160a4071cd3050385ebc39",
          "ok": true,
          "usdc_transfer": true,
          "amount": 50,
          "from": "0x79521ee30aee69e8742af1dc72ec42dc577fdf2e",
          "to": "0xf00d80b1335b66935c4286f522128832a18c14f7",
          "block_time": "2026-12-13 20:07 UTC",
          "note": ""
        }
      ],
      "total_usdc": 60,
      "decoded": 2,
      "verdict": "2/2 hashes decoded: total 60 USDC transferred"
    },
  validate(q) {
    const parts = String(q?.txs || q?.tx || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return { ok: false, error: "missing_txs", hint: "comma-separated 0x tx hashes, max 10" };
    if (parts.length > 10) return { ok: false, error: "too_many_txs", hint: "max 10 per audit" };
    for (const p of parts) if (!parseTxHash(p)) return { ok: false, error: "invalid_tx_hash", hint: p.slice(0, 12) + "... not a 32-byte 0x hash" };
    return { ok: true, value: { txs: parts } };
  },
  async run(v, opts = {}) {
    const rows = [];
    for (const h of v.txs) rows.push(await decodeTx(h, opts));
    const total = rows.reduce((s, r) => s + (r.usdc_transfer ? r.amount : 0), 0);
    const decoded = rows.filter((r) => r.usdc_transfer).length;
    const bad = rows.length - decoded;
    const verdict = decoded === 0
      ? "no decoded transfers in " + rows.length + " hash(es) - check the hashes (Base mainnet only)"
      : decoded + "/" + rows.length + " hashes decoded: total " + total + " USDC transferred" + (bad ? "; " + bad + " not found/pending/reverted" : "");
    return { ok: true, result: { transactions: rows, total_usdc: total, decoded, verdict } };
  },
};
