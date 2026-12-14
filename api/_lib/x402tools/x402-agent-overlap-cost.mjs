// x402-agent-overlap-cost: the agent overlap tax. Three agents on one
// task each re-read the same 5k-token brief and produce three versions
// of overlapping work, when one coordinator plus a 20 percent summary
// read would cover the same ground. This tool prices the parallel
// fleet month, the coordinator month, savings, and verdicts: more than
// three agents per task so one coordinator with a summary, 2 to 3 so a
// shared doc, or solo already so nothing to save. Offline arithmetic.
// Send tasks_per_month=, agents_per_task=, context_tokens=,
// read_share_pct=, price_in_per_M=. $0.002 USDC on Base. Preview at
// /api/x402/x402-agent-overlap-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const agentOverlapTool = {
  slug: "x402-agent-overlap-cost",
  path: "/api/x402/x402-agent-overlap-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Overlap Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Agent overlap tax: three agents on one task each re-read the same 5k-token brief and produce three versions of overlapping work, when one coordinator plus a 20 percent summary read would cover the same ground. Offline arithmetic, JSON, no API key, free preview endpoint. Send tasks_per_month=, agents_per_task=, context_tokens=, read_share_pct=, price_in_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-agent-overlap-cost-preview.",
  params: {
    tasks_per_month: { description: "tasks run through the multi-agent flow per month, whole number" },
    agents_per_task: { description: "agents working each task in parallel, whole number" },
    context_tokens: { description: "tokens of the shared brief every agent re-reads" },
    read_share_pct: { description: "tokens a coordinator summary costs, percent of the brief" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
  },
  required: ["tasks_per_month", "agents_per_task", "context_tokens", "read_share_pct", "price_in_per_M"],
  exampleQuery: { tasks_per_month: "100", agents_per_task: "3", context_tokens: "5000", read_share_pct: "20", price_in_per_M: "3" },
  outputSchema: { type: "object", properties: { fleet_month_usd: { type: "number" }, "coordinator_month_usd": { "type": "number" }, "savings_coordinator_usd": { "type": "number" }, "savings_share_pct": { "type": "number" }, "brief_read_per_agent_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "fleet_month_usd": 4.5,
      "coordinator_month_usd": 1.8,
      "savings_coordinator_usd": 2.7,
      "savings_share_pct": 60,
      "brief_read_per_agent_usd": 0.015,
      "money_note": "100 tasks x 3 agents x 5000 tokens = $4.5/mo; coordinator + 20% summary = $1.8 (60% saved)",
      "headline": "share one doc: 3 agents per task cost $4.5/mo in repeated brief reads, small enough that a shared doc beats a coordinator layer",
      "action": "put the brief in one shared doc agents append to instead of re-reading: savings $2.7/mo with no new orchestration"
    },
  validate(q) {
    const out = {};
    for (const k of ["tasks_per_month", "agents_per_task", "context_tokens", "read_share_pct", "price_in_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.tasks_per_month) || out.tasks_per_month < 1) return { ok: false, error: "tasks_per_month_invalid" };
    if (!Number.isInteger(out.agents_per_task) || out.agents_per_task < 1) return { ok: false, error: "agents_per_task_invalid" };
    if (out.read_share_pct > 100) return { ok: false, error: "read_share_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const pin = v.price_in_per_M / 1e6;
    const fleet = v.tasks_per_month * v.agents_per_task * v.context_tokens * pin;
    const coord = v.tasks_per_month * v.context_tokens * (1 + v.read_share_pct / 100) * pin;
    const savings = Math.max(0, r4(fleet - coord));
    const share = fleet > 0 ? Math.round((Math.max(0, fleet - coord) / fleet) * 1000) / 10 : 0;
    let headline, action;
    if (v.agents_per_task > 3) {
      headline = `one coordinator: ${v.agents_per_task} agents each re-read the ${v.context_tokens}-token brief on ${v.tasks_per_month} tasks for $${r4(fleet)}/mo, with the same ground covered ${v.agents_per_task} times`;
      action = `run one coordinator and hand the rest a ${v.read_share_pct}% summary: the month drops to $${r4(coord)} and saves $${savings} (${share}% of the overlap bill)`;
    } else if (v.agents_per_task >= 2) {
      headline = `share one doc: ${v.agents_per_task} agents per task cost $${r4(fleet)}/mo in repeated brief reads, small enough that a shared doc beats a coordinator layer`;
      action = `put the brief in one shared doc agents append to instead of re-reading: savings $${savings}/mo with no new orchestration`;
    } else {
      headline = `solo already: one agent per task costs $${r4(fleet)}/mo in brief reads, nothing duplicated to recover`;
      action = `no change needed; revisit when tasks gain a second agent, each extra reader re-bills the full ${v.context_tokens}-token brief at $${r4(v.context_tokens * pin)} per task`;
    }
    return { ok: true, result: {
      fleet_month_usd: r4(fleet),
      coordinator_month_usd: r4(coord),
      savings_coordinator_usd: savings,
      savings_share_pct: share,
      brief_read_per_agent_usd: r4(v.context_tokens * pin),
      money_note: `${v.tasks_per_month} tasks x ${v.agents_per_task} agents x ${v.context_tokens} tokens = $${r4(fleet)}/mo; coordinator + ${v.read_share_pct}% summary = $${r4(coord)} (${share}% saved)`,
      headline,
      action,
    } };
  },
};
