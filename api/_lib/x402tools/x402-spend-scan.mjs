// x402-spend-scan: window spend monitor. tx-audit decodes hashes you already
// know; this scans Base for USDC transfers SENT FROM a wallet in the last
// 1-24 hours (eth_getLogs with a sender topic filter, chunked per hour) and
// returns the total, count, and top recipients. Agents use it to watch their
// own burn rate across sellers. Charged $0.005 when the scan resolves.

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

export const spendScanTool = {
  slug: "x402-spend-scan",
  path: "/api/x402/x402-spend-scan",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Spend Scan",
  tags: ["x402", "spend", "monitoring", "usdc", "base"],
  description:
    "x402 spend scan: What is your agent burn rate? Send a wallet address and I scan Base USDC transfers SENT FROM it over the last 1-24 hours: total spent, number of payments, top 5 recipients with amounts. Monitoring complement to tx audits: no hashes needed, just the wallet. Charged when the scan resolves. $0.005 USDC on Base. Preview at /api/x402/x402-spend-scan-preview.",
  params: {
    wallet: { description: "Wallet address to scan" },
    hours: { description: "Optional lookback 1-24 hours, default 24" },
  },
  required: ["wallet"],
  exampleQuery: { wallet: "0xF0c793636277356DC2c12F215e770E415957edbf", hours: "24" },
  outputSchema: {
    type: "object",
    properties: { total_usdc: { type: "number" }, payments: { type: "number" }, top_recipients: { type: "array" }, "wallet": { "type": "string" }, "hours": { "type": "number" }, "verdict": { "type": "string" } },
    required: ["total_usdc", "payments", "top_recipients"],
  },
  outputExample: {
      "wallet": "0xF0c793636277356DC2c12F215e770E415957edbf",
      "hours": 24,
      "payments": 0,
      "total_usdc": 0,
      "top_recipients": [],
      "verdict": "no outgoing USDC from this wallet in the last 24h - it either idles or sends on another chain"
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
      return { ok: true, result: { wallet: v.wallet, hours: v.hours, payments: 0, total_usdc: 0, top_recipients: [], verdict: "rpc unavailable: could not reach Base node - retry shortly" } };
    }
    // Base ~2s blocks -> 1800 blocks per hour
    const perHour = 1800;
    const fromTopic = "0x" + "0".repeat(24) + v.wallet.toLowerCase().slice(2);
    const rows = new Map();
    for (let i = 0; i < v.hours; i++) {
      const toBlock = latest - i * perHour;
      const fromBlock = Math.max(0, toBlock - perHour + 1);
      let logs = [];
      try {
        logs = await _getLogs({ address: USDC, fromBlock: "0x" + fromBlock.toString(16), toBlock: "0x" + toBlock.toString(16), topics: [TRANSFER_TOPIC, fromTopic] }) || [];
      } catch { logs = []; }
      for (const log of logs) {
        if (!log.topics || log.topics.length < 3) continue;
        const to = "0x" + log.topics[2].slice(26);
        const amount = parseInt(log.data, 16) / 1e6;
        const row = rows.get(to) || { to, amount: 0, payments: 0 };
        row.amount += amount;
        row.payments += 1;
        rows.set(to, row);
      }
    }
    const top = [...rows.values()].sort((a, b) => b.amount - a.amount).slice(0, 5);
    const total = top.length ? [...rows.values()].reduce((s, r) => s + r.amount, 0) : 0;
    const payments = [...rows.values()].reduce((s, r) => s + r.payments, 0);
    const verdict = payments === 0
      ? "no outgoing USDC from this wallet in the last " + v.hours + "h - it either idles or sends on another chain"
      : total + " USDC sent in " + v.hours + "h across " + payments + " payments" + (top.length ? " - top receiver " + top[0].to.slice(0, 10) + "... took " + top[0].amount : "");
    return { ok: true, result: { wallet: v.wallet, hours: v.hours, payments, total_usdc: total, top_recipients: top, verdict } };
  },
};
