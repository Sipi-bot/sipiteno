// x402-agent-unit-economics: answers the TOKEN2049 panel question "who actually
// captures the value" - per successful task, does the agent OPERATOR keep money
// or feed the model+tool stack? Adds model spend, tool spend and the human fix
// bill on failures against revenue per task. Verdicts: profitable / thin /
// underwater. Pure math, no account. $0.002 USDC on Base. Preview at the
// -preview URL.

const r4 = (x) => Math.round(x * 10000) / 10000;

// --- pure helpers (unit-tested) ---

export function unitEconVerdict({ margin_pct } = {}) {
  const pct = Number(margin_pct);
  if (pct >= 40) return "profitable";
  if (pct >= 10) return "thin";
  return "underwater";
}

export function unitEconCopy(verdict) {
  const copy = {
    profitable: {
      money_note: "unit economics: after model spend, tool calls and the human fix bill on failures, the operator keeps most of each task's revenue - volume compounds into profit, not into model-vendor invoices",
      headline: "profitable: each task clears its full stack cost and leaves real operator margin - scale volume before touching price",
      action: "hold the failure rate where it is, route more tasks to this agent, and re-run this check only when model pricing or tool costs move",
    },
    thin: {
      money_note: "unit economics: the agent survives but the stack eats nearly everything - one model price hike or one sloppy failure week pushes it underwater",
      headline: "thin: margin exists but the stack takes most of it - cut the biggest cost line before you scale",
      action: "attack the largest of model cost, tool costs or the failure fix bill first, then re-check the margin before adding volume",
    },
    underwater: {
      money_note: "unit economics: every successful task pays the stack and still loses money - each extra task deepens the hole",
      headline: "underwater: cost per task exceeds revenue - the agent is subsidizing its own usage",
      action: "raise revenue per task, drop the model to a cheaper tier, or pause this task type until the stack cost fits under revenue",
    },
  };
  return copy[verdict];
}

export function unitEcon(v = {}) {
  const revenue = Number(v.revenue_per_task_usd);
  const model = Number(v.model_cost_usd);
  const tools = Number(v.tool_costs_usd);
  const fr = Number(v.failure_rate_pct);
  const fixMin = v.human_fix_minutes_per_failure === undefined || v.human_fix_minutes_per_failure === "" ? 15 : Number(v.human_fix_minutes_per_failure);
  const hourly = v.human_hourly_usd === undefined || v.human_hourly_usd === "" ? 40 : Number(v.human_hourly_usd);

  const failure_bill = (fr / 100) * ((fixMin / 60) * hourly);
  const cost = model + tools + failure_bill;
  const margin = revenue - cost;
  const margin_pct = Math.round((margin / revenue) * 1000) / 10;
  const verdict = unitEconVerdict({ margin_pct });
  const copy = unitEconCopy(verdict);

  return {
    verdict,
    cost_per_task_usd: r4(cost),
    margin_usd: r4(margin),
    margin_pct,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
  };
}

// --- tool object ---

export const agentUnitEconomicsTool = {
  slug: "x402-agent-unit-economics",
  path: "/api/x402/x402-agent-unit-economics",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Unit Economics Desk",
  tags: ["agent-tools", "economics", "margins", "operators"],
  description:
    "x402-agent-unit-economics answers who captures the value: per successful task it adds model spend, tool spend and the human fix bill on failures against revenue - cost_per_task_usd, margin_usd, margin_pct, verdict profitable / thin / underwater. Pure math, no account, $0.002 on Base. Params: revenue_per_task_usd= (required), model_cost_usd=, tool_costs_usd=, failure_rate_pct= (0-95), human_fix_minutes_per_failure=, human_hourly_usd=.",
  params: {
    revenue_per_task_usd: { description: "revenue the operator earns per successful task, required, > 0" },
    model_cost_usd: { description: "model spend per task, >= 0" },
    tool_costs_usd: { description: "tool/API spend per task, >= 0" },
    failure_rate_pct: { description: "share of tasks that fail and need a human fix, 0-95" },
    human_fix_minutes_per_failure: { description: "human minutes per failure, default 15" },
    human_hourly_usd: { description: "human hourly cost in USD, default 40" },
  },
  required: ["revenue_per_task_usd", "model_cost_usd", "tool_costs_usd", "failure_rate_pct"],
  exampleQuery: {
    revenue_per_task_usd: "0.50",
    model_cost_usd: "0.04",
    tool_costs_usd: "0.01",
    failure_rate_pct: "0.5",
    human_fix_minutes_per_failure: "10",
    human_hourly_usd: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string" },
      cost_per_task_usd: { type: "number" },
      margin_usd: { type: "number" },
      margin_pct: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["verdict", "cost_per_task_usd", "margin_usd", "margin_pct", "money_note", "headline", "action"],
  },
  outputExample: {
      "verdict": "profitable",
      "cost_per_task_usd": 0.0792,
      "margin_usd": 0.4208,
      "margin_pct": 84.2,
      "money_note": "unit economics: after model spend, tool calls and the human fix bill on failures, the operator keeps most of each task's revenue - volume compounds into profit, not into model-vendor invoices",
      "headline": "profitable: each task clears its full stack cost and leaves real operator margin - scale volume before touching price",
      "action": "hold the failure rate where it is, route more tasks to this agent, and re-run this check only when model pricing or tool costs move"
    },
  validate(q) {
    if (q?.revenue_per_task_usd === undefined || String(q.revenue_per_task_usd).trim() === "") return { ok: false, error: "revenue_per_task_usd_required" };
    const revenue_per_task_usd = Number(q.revenue_per_task_usd);
    if (!Number.isFinite(revenue_per_task_usd) || revenue_per_task_usd <= 0) return { ok: false, error: "revenue_per_task_usd_invalid (positive number)" };
    const model_cost_usd = Number(q.model_cost_usd);
    if (!Number.isFinite(model_cost_usd) || model_cost_usd < 0) return { ok: false, error: "model_cost_usd_invalid (non-negative number)" };
    const tool_costs_usd = Number(q.tool_costs_usd);
    if (!Number.isFinite(tool_costs_usd) || tool_costs_usd < 0) return { ok: false, error: "tool_costs_usd_invalid (non-negative number)" };
    if (q?.failure_rate_pct === undefined || String(q.failure_rate_pct).trim() === "") return { ok: false, error: "failure_rate_pct_required" };
    const failure_rate_pct = Number(q.failure_rate_pct);
    if (!Number.isFinite(failure_rate_pct) || failure_rate_pct < 0 || failure_rate_pct > 95) return { ok: false, error: "failure_rate_pct_invalid (want number 0-95)" };
    let human_fix_minutes_per_failure = 15;
    if (q.human_fix_minutes_per_failure !== undefined && q.human_fix_minutes_per_failure !== "") {
      human_fix_minutes_per_failure = Number(q.human_fix_minutes_per_failure);
      if (!Number.isFinite(human_fix_minutes_per_failure) || human_fix_minutes_per_failure <= 0) return { ok: false, error: "human_fix_minutes_per_failure_invalid (positive number)" };
    }
    let human_hourly_usd = 40;
    if (q.human_hourly_usd !== undefined && q.human_hourly_usd !== "") {
      human_hourly_usd = Number(q.human_hourly_usd);
      if (!Number.isFinite(human_hourly_usd) || human_hourly_usd <= 0) return { ok: false, error: "human_hourly_usd_invalid (positive number)" };
    }
    return { ok: true, value: {
      revenue_per_task_usd,
      model_cost_usd,
      tool_costs_usd,
      failure_rate_pct,
      human_fix_minutes_per_failure,
      human_hourly_usd,
    } };
  },
  async run(v) {
    return unitEcon(v);
  },
};

export default agentUnitEconomicsTool;
