// x402-revenue-scan: income scanner, the mirror of spend-scan. Scans Base
// for USDC transfers RECEIVED BY a wallet over the last 1-24 hours
// (eth_getLogs with a recipient topic filter, chunked per hour) and returns
// the total earned, payment count, and top payers. Send a seller's payTo
// address to estimate its real revenue. Charged $0.005 when the scan resolves.

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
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

export const revenueScanTool = {
  slug: "x402-revenue-scan",
  path: "/api/x402/x402-revenue-scan",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Revenue Scan",
  tags: ["x402", "revenue", "monitoring", "usdc", "base"],
  description:
    "Use when you need to know what an x402 seller wallet actually earned in the last 1-24 h. How much does an x402 seller actually earn? Send a payTo wallet address and I scan Base USDC transfers RECEIVED BY it over the last 1-24 hours: total earned, payment count, top 5 payers with amounts. The mirror of a spend scan, for the seller side. Charged when the scan resolves. $0.005 USDC on Base. Preview at /api/x402/x402-revenue-scan-preview.",
  params: {
    wallet: { description: "Wallet address to scan (use the seller's payTo)" },
    hours: { description: "Optional lookback 1-24 hours, default 24" },
  },
  required: ["wallet"],
  exampleQuery: { wallet: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", hours: "24" },
  outputSchema: {
    type: "object",
    properties: { total_usdc: { type: "number" }, payments: { type: "number" }, top_payers: { type: "array" }, "wallet": { "type": "string" }, "hours": { "type": "number" }, "verdict": { "type": "string" } },
    required: ["total_usdc", "payments", "top_payers"],
  },
  outputExample: {
      "wallet": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
      "hours": 24,
      "payments": 51,
      "total_usdc": 0.159,
      "top_payers": [
        {
          "from": "0x171d8021b98c53dcbb3c9c30cbbbeb1b01850fca",
          "amount": 0.159,
          "payments": 51
        }
      ],
      "verdict": "0.159 USDC received in 24h across 51 payments - top payer 0x171d8021... sent 0.159"
    },
  validate(q) {
    const w = String(q?.wallet || "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(w)) return { ok: false, error: "invalid_wallet", hint: "40-hex 0x address" };
    let h = Number(String(q?.hours ?? 24).trim() || 24);
    if (!Number.isFinite(h) || h < 1 || h > 24) h = 24;
    return { ok: true, value: { wallet: w, hours: Math.round(h) } };
  },
  async run(v, { fetch: fetchImpl = fetch, eth_getLogs: getLogs, eth_getBlockNumber: getBlockNumber } = {}) {
    const _f = fetchImpl;
    const _getLogs = getLogs || ((p) => rpc("eth_getLogs", [p], _f));
    const _getBlockNumber = getBlockNumber || (() => rpc("eth_blockNumber", [], _f));
    let latest = 0;
    let rpcOk = true;
    try { latest = parseInt(await _getBlockNumber(), 16); } catch { rpcOk = false; }
    if (!rpcOk) {
      return { ok: true, result: { wallet: v.wallet, hours: v.hours, payments: 0, total_usdc: 0, top_payers: [], verdict: "rpc unavailable: could not reach Base node - retry shortly" } };
    }
    // Base ~2s blocks -> 1800 blocks per hour
    const perHour = 1800;
    const toTopic = "0x" + "0".repeat(24) + v.wallet.toLowerCase().slice(2);
    const rows = new Map();
    for (let i = 0; i < v.hours; i++) {
      const toBlock = latest - i * perHour;
      const fromBlock = Math.max(0, toBlock - perHour + 1);
      let logs = [];
      try {
        logs = await _getLogs({ address: USDC, fromBlock: "0x" + fromBlock.toString(16), toBlock: "0x" + toBlock.toString(16), topics: [TRANSFER_TOPIC, null, toTopic] }) || [];
      } catch { logs = []; }
      for (const log of logs) {
        if (!log.topics || log.topics.length < 3) continue;
        const from = "0x" + log.topics[1].slice(26);
        const amount = parseInt(log.data, 16) / 1e6;
        const row = rows.get(from) || { from, amount: 0, payments: 0 };
        row.amount += amount;
        row.payments += 1;
        rows.set(from, row);
      }
    }
    const top = [...rows.values()].sort((a, b) => b.amount - a.amount).slice(0, 5);
    for (const r of top) r.amount = Math.round(r.amount * 1e6) / 1e6;
    const total = Math.round([...rows.values()].reduce((s, r) => s + r.amount, 0) * 1e6) / 1e6;
    const payments = [...rows.values()].reduce((s, r) => s + r.payments, 0);
    const verdict = payments === 0
      ? "no incoming USDC to this wallet in the last " + v.hours + "h - no sales or payouts in the window"
      : total + " USDC received in " + v.hours + "h across " + payments + " payments" + (top.length ? " - top payer " + top[0].from.slice(0, 10) + "... sent " + top[0].amount : "");
    return { ok: true, result: { wallet: v.wallet, hours: v.hours, payments, total_usdc: total, top_payers: top, verdict } };
  },
};
