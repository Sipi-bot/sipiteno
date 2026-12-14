// x402-duplicate-work-tax: the coordination tax. When several agents
// work without shared memory, some do the same job twice, and every
// duplicate burns a full call bill for a result that already existed.
// This tool prices duplicated spend per month, clean spend, the waste
// share, and verdicts: overlap over 20 percent so give the agents a
// shared task board or memory, 5 to 20 percent so assign one owner per
// task type, or under 5 percent so coordination is fine. Offline
// arithmetic. Send agent_count=, calls_per_agent=, overlap_pct=,
// tokens_in=, tokens_out=, price_in_per_M=, price_out_per_M=. $0.002
// USDC on Base. Preview at /api/x402/x402-duplicate-work-tax-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const duplicateWorkTool = {
  slug: "x402-duplicate-work-tax",
  path: "/api/x402/x402-duplicate-work-tax",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Duplicate Work Tax",
  tags: ["apis", "economics", "ai-agents"],
  description: "Coordination tax: when several agents work without shared memory, some do the same job twice, and every duplicate burns a full call bill for a result that already existed. Offline arithmetic, JSON, no API key, free preview endpoint. Send agent_count=, calls_per_agent=, overlap_pct=, tokens_in=, tokens_out=, price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-duplicate-work-tax-preview.",
  params: {
    agent_count: { description: "agents doing similar work, whole number, 2 or more" },
    calls_per_agent: { description: "tool or model calls per agent per month" },
    overlap_pct: { description: "share of calls that another agent also did, percent" },
    tokens_in: { description: "input tokens per call" },
    tokens_out: { description: "output tokens per call" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["agent_count", "calls_per_agent", "overlap_pct", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { agent_count: "3", calls_per_agent: "5000", overlap_pct: "25", tokens_in: "4000", tokens_out: "500", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { wasted_monthly_usd: { type: "number" }, "clean_monthly_usd": { "type": "number" }, "waste_share_pct": { "type": "number" }, "savings_per_agent_monthly_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "clean_monthly_usd": 292.5,
      "wasted_monthly_usd": 73.13,
      "waste_share_pct": 25,
      "savings_per_agent_monthly_usd": 24.375,
      "money_note": "25% of 3x5000 calls are duplicates burning $73.13/mo; dedup saves ~$24.375/mo per agent",
      "headline": "give the agents shared memory: 3 agents duplicating 25% of work waste $73.13/mo of $292.5 total spend, that is 25% of the bill burned on results that already existed",
      "action": "one shared task board or memory with claimed tasks removes most duplicates: at 5000 calls per agent this saves about $24.375/mo per agent that stops repeating work"
    },
  validate(q) {
    const out = {};
    for (const k of ["agent_count", "calls_per_agent", "overlap_pct", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.agent_count) || out.agent_count < 2) return { ok: false, error: "agent_count_invalid" };
    if (out.overlap_pct > 100) return { ok: false, error: "overlap_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const K = (v.tokens_in * v.price_in_per_M + v.tokens_out * v.price_out_per_M) / 1e6;
    const clean = v.agent_count * v.calls_per_agent * K;
    const o = v.overlap_pct / 100;
    const wasted = v.agent_count * v.calls_per_agent * o * K;
    const savedPerAgent = r4(v.calls_per_agent * o * K);
    let headline, action;
    if (v.overlap_pct > 20) {
      headline = `give the agents shared memory: ${v.agent_count} agents duplicating ${v.overlap_pct}% of work waste $${r2(wasted)}/mo of $${r2(clean)} total spend, that is ${v.overlap_pct}% of the bill burned on results that already existed`;
      action = `one shared task board or memory with claimed tasks removes most duplicates: at ${v.calls_per_agent} calls per agent this saves about $${savedPerAgent}/mo per agent that stops repeating work`;
    } else if (v.overlap_pct >= 5) {
      headline = `assign one owner per task type: ${v.agent_count} agents overlap on ${v.overlap_pct}% of calls, wasting $${r2(wasted)}/mo, small enough that process fixes beat tooling`;
      action = `route each task type to a single agent (or check a shared checklist first) and re-measure; if overlap still climbs past 20 percent, add a shared task board`;
    } else {
      headline = `coordination is fine: ${v.agent_count} agents overlap on only ${v.overlap_pct}% of calls, wasting $${r2(wasted)}/mo of $${r2(clean)} spend`;
      action = `no change needed; re-measure after adding an agent, overlap usually grows with headcount`;
    }
    return { ok: true, result: {
      clean_monthly_usd: r2(clean),
      wasted_monthly_usd: r2(wasted),
      waste_share_pct: clean > 0 ? Math.round((wasted / clean) * 1000) / 10 : 0,
      savings_per_agent_monthly_usd: savedPerAgent,
      money_note: `${v.overlap_pct}% of ${v.agent_count}x${v.calls_per_agent} calls are duplicates burning $${r2(wasted)}/mo; dedup saves ~$${savedPerAgent}/mo per agent`,
      headline,
      action,
    } };
  },
};
