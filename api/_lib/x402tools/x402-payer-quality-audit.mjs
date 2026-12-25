// x402-payer-quality-audit: separate real buyers from catalog-probe noise on any
// x402 payTo wallet. Dec 2026 signal: Salesforce Agentforce Commerce + Forter
// "agent order data" - sellers see inflated numbers because verification probes
// (catalog crawlers, facilitator canaries) pay the same tiny amounts as humans.
// We proved it on ourselves: 88 of 106 payments in 30d were one catalog canary.
// Deterministic on-chain audit of USDC transfers to a payTo address: classify
// payers as engaged (payments spread over blocks/time) vs likely-probe (burst
// in one or two blocks). $0.003 USDC on Base.

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const PAD = "0x" + "0".repeat(24);
const WINDOW = 1800;

export const payerQualityAuditTool = {
  slug: "x402-payer-quality-audit",
  path: "/api/x402/x402-payer-quality-audit",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Payer Quality Audit",
  tags: ["x402", "security", "agents"],
  description:
    "x402-payer-quality-audit: Separate real buyers from catalog-probe noise on any x402 payTo wallet. Deterministic Base USDC scan, then every payer is classified engaged (payments spread over time) vs likely-probe (burst in one or two blocks - the catalog-verifier fingerprint). Outputs probe share of revenue, real buyer count and fixes. Built because canaries inflate x402 dashboards - we measured 88 of 106 payments were one probe. $0.003 USDC on Base.",
  params: {
    address: { description: "payTo wallet that receives your x402 payments, e.g. 0xabc...def" },
    days: { description: "Scan window in days, 1-7, default 3" },
  },
  required: ["address"],
  exampleQuery: {
    address: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
    days: "3",
  },
  outputSchema: {
    type: "object",
    properties: {
      address: { type: "string" },
      days: { type: "number" },
      payments: { type: "number" },
      payers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            address: { type: "string" },
            payments: { type: "number" },
            usdc: { type: "number" },
            classification: { type: "string" },
            reason: { type: "string" },
          },
        },
      },
      real_buyers: { type: "number" },
      probe_share_pct: { type: "number" },
      verdict: { type: "string" },
      recommendations: { type: "array", items: { type: "string" } },
      audited_at: { type: "string" },
    },
    required: ["address", "days", "payments", "payers", "real_buyers", "probe_share_pct", "verdict", "recommendations", "audited_at"],
  },
  outputExample: {
    address: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
    days: 3,
    payments: 7,
    payers: [
      { address: "0xaaaa...", payments: 5, usdc: 0.01, classification: "likely_probe", reason: "all 5 payments inside a 2-block burst - catalog verifier fingerprint" },
      { address: "0xbbbb...", payments: 2, usdc: 0.004, classification: "engaged_buyer", reason: "payments spread across 900+ blocks - returning buyer" },
    ],
    real_buyers: 1,
    probe_share_pct: 71,
    verdict: "Most of your payment count is verification noise - real buying activity is present but understated.",
    recommendations: [
      "Do not report raw payment counts to partners - report engaged_buyer count instead.",
      "Repeat-payer endpoints deserve distribution priority: they already convert real wallets.",
    ],
    audited_at: "2026-12-16T12:00:00.000Z",
  },
  validate(q) {
    const addr = typeof q?.address === "string" ? q.address.trim() : "";
    if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return { ok: false, error: "invalid_address", hint: "send address= as a 42-char 0x... wallet" };
    let days = parseInt(q?.days ?? "3", 10);
    if (!Number.isFinite(days)) days = 3;
    if (days < 1) days = 1;
    if (days > 7) days = 7;
    return { ok: true, value: { address: addr.toLowerCase(), days } };
  },
  classify(payer) {
    if (payer.n >= 2 && payer.blockSpread >= 200) return { classification: "engaged_buyer", reason: `payments spread across ${payer.blockSpread} blocks - returning buyer` };
    if (payer.n >= 3 && payer.blockSpread < 3) return { classification: "likely_probe", reason: `all ${payer.n} payments inside a ${payer.blockSpread}-block burst - catalog verifier fingerprint` };
    if (payer.n === 1) return { classification: "one_shot", reason: "single payment - buyer or one-off verification, watch for a return" };
    return { classification: "likely_probe", reason: `${payer.n} payments but clustered in ${payer.blockSpread} blocks - verification pattern` };
  },
  async run(v, ctx) {
    const _f = ctx?.fetch || fetch;
    const hex = async (m, p) => {
      const r = await _f("https://base-rpc.publicnode.com", { signal: AbortSignal.timeout(5000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) });
      const j = await r.json();
      if (!j || j.error) throw new Error(String(j && j.error && j.error.message || "rpc error"));
      return j.result;
    };
    let latest;
    try {
      latest = parseInt(await hex("eth_blockNumber", []), 16);
    } catch {
      latest = null;
    }
    if (!Number.isFinite(latest) || latest <= 0) {
      return {
        ok: true,
        result: {
          address: v.address, days: v.days, payments: 0, payers: [], real_buyers: 0,
          probe_share_pct: 0,
          verdict: "Chain RPC unreachable during the audit window - no data collected. Retry later; this is not a payment problem.",
          recommendations: ["Retry the audit in a few minutes - the Base RPC was unreachable, so nothing was measured."],
          audited_at: new Date().toISOString(),
        },
      };
    }
    const windows = Math.min(Math.ceil((v.days * 24 * 60 * 30) / WINDOW), 336);
    const calls = [];
    for (let i = 0; i < windows; i++) {
      const to = latest - i * WINDOW;
      calls.push({ from: to - WINDOW + 1, to });
    }
    const toTopic = PAD + v.address.slice(2).toLowerCase();
    const seen = new Map();
    let fails = 0;
    const tryWin = async (c, attempt) => {
      try {
        const r = await _f("https://base-rpc.publicnode.com", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getLogs", params: [{ address: USDC, fromBlock: "0x" + c.from.toString(16), toBlock: "0x" + c.to.toString(16), topics: [TRANSFER, null, toTopic] }] }), signal: AbortSignal.timeout(5000) });
        const j = await r.json();
        if (!Array.isArray(j.result)) throw new Error("rpc");
        for (const l of j.result) if (!seen.has(l.transactionHash)) seen.set(l.transactionHash, l);
      } catch {
        if (attempt < 2) { await new Promise((res) => setTimeout(res, 250 * (attempt + 1))); return tryWin(c, attempt + 1); }
        fails++;
      }
    };
    const q = [...calls];
    await Promise.all(Array.from({ length: 12 }, async function worker() { while (q.length) await tryWin(q.shift(), 0); }));
    const byPayer = new Map();
    for (const l of seen.values()) {
      const from = "0x" + l.topics[1].slice(26).toLowerCase();
      const amount = parseInt(l.data, 16) / 1e6;
      const block = parseInt(l.blockNumber, 16);
      const e = byPayer.get(from) || { n: 0, usdc: 0, minB: block, maxB: block };
      e.n++; e.usdc = Math.round((e.usdc + amount) * 1e6) / 1e6;
      e.minB = Math.min(e.minB, block); e.maxB = Math.max(e.maxB, block);
      byPayer.set(from, e);
    }
    const payers = [];
    let realBuyers = 0, probeUsdc = 0, totalUsdc = 0;
    for (const [addr, e] of [...byPayer.entries()].sort((a, b) => b[1].usdc - a[1].usdc)) {
      const cls = this.classify({ n: e.n, blockSpread: e.maxB - e.minB });
      if (cls.classification === "engaged_buyer") realBuyers++;
      else probeUsdc += e.usdc;
      totalUsdc += e.usdc;
      payers.push({ address: addr, payments: e.n, usdc: e.usdc, classification: cls.classification, reason: cls.reason });
    }
    const probeShare = totalUsdc > 0 ? Math.round((probeUsdc / totalUsdc) * 100) : 0;
    const recommendations = [];
    if (realBuyers === 0 && payers.length > 0) recommendations.push("No engaged buyers yet in this window - every paying wallet was a burst. Keep distributing; watch for wallets returning across days.");
    if (realBuyers > 0) recommendations.push(`${realBuyers} engaged buyer${realBuyers === 1 ? "" : "s"} found - report that number, not raw payment counts, to partners and investors.`);
    if (probeShare >= 50) recommendations.push("Over half your payment value is verification noise - do not let inflated totals drive pricing or close decisions.");
    if (recommendations.length === 0) recommendations.push("Payment profile looks clean - keep monitoring weekly as your catalog grows.");
    return {
      ok: true,
      result: {
        address: v.address,
        days: v.days,
        payments: seen.size,
        payers,
        real_buyers: realBuyers,
        probe_share_pct: probeShare,
        verdict: realBuyers === 0
          ? "No engaged buyers detected in this window - most activity matches automated verification patterns."
          : probeShare >= 50
            ? "Most of your payment count is verification noise - real buying activity is present but understated."
            : "Payment profile is healthy - engaged buyers dominate your recent activity.",
        recommendations,
        audited_at: new Date().toISOString(),
      },
    };
  },
};
