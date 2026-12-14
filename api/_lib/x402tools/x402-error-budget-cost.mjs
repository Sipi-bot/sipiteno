// x402-error-budget-cost: Sentry-bill-shock analog for agentic economy - what
// does your error budget burn in real dollars? Failed-call refunds + downtime
// cost against the monthly budget, with burn_budget / burn_warning /
// budget_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function errorBudgetCost(v) {
  const failed_calls = round2((v.calls_per_month * v.errors_per_1000) / 1000);
  const error_refund_usd = round2(failed_calls * v.cost_per_call_usd);
  const downtime_cost_usd = round2(v.downtime_minutes * v.cost_per_downtime_minute_usd);
  const total_incident_cost_usd = round2(error_refund_usd + downtime_cost_usd);
  const budget_burn_pct = round2((total_incident_cost_usd / v.budget_monthly_usd) * 100);
  let verdict;
  if (budget_burn_pct > 100) verdict = "burn_budget";
  else if (budget_burn_pct > 50) verdict = "burn_warning";
  else verdict = "budget_healthy";
  const copy = {
    burn_budget: {
      money_note: "error budget: incidents already cost more than the whole monthly budget - every shipped feature this month is financed by reliability debt",
      action: "freeze risky deploys and fix the top error class first; retries burning per-call cost on a broken path are the fastest leak",
    },
    burn_warning: {
      money_note: "error budget: incidents eat over half the monthly budget - one bad rollout away from burning it all",
      action: "add a circuit breaker on the costliest failure path and alert on error rate, not just downtime",
    },
    budget_healthy: {
      money_note: "error budget: incidents cost well under half the monthly budget - reliability is not your bottleneck right now",
      action: "no action needed; re-check after any traffic jump or new agent rollout",
    },
  };
  const headline = `${verdict}: ${total_incident_cost_usd.toFixed(2)} USD of the ${v.budget_monthly_usd.toFixed(2)} USD budget burned (${budget_burn_pct.toFixed(2)}%)`;
  return {
    failed_calls,
    error_refund_usd,
    downtime_cost_usd,
    total_incident_cost_usd,
    budget_burn_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const errorBudgetCostTool = {
  slug: "x402-error-budget-cost",
  path: "/api/x402/x402-error-budget-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Error Budget Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-error-budget-cost: what does your error budget burn in dollars? Sums failed-call refund cost (calls x errors_per_1000 x cost_per_call) plus downtime cost against the monthly budget, returning burn_budget / burn_warning / budget_healthy with burn percent. Params: calls_per_month=, cost_per_call_usd=, errors_per_1000= (required), downtime_minutes=, cost_per_downtime_minute_usd=, budget_monthly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    calls_per_month: { description: "agent API calls per month, required" },
    cost_per_call_usd: { description: "cost per call you pay or charge, required" },
    errors_per_1000: { description: "failed calls per 1000, required" },
    downtime_minutes: { description: "downtime minutes per month, default 0" },
    cost_per_downtime_minute_usd: { description: "cost per downtime minute, default 50" },
    budget_monthly_usd: { description: "monthly error/reliability budget, default 500" },
  },
  required: ["calls_per_month", "cost_per_call_usd", "errors_per_1000"],
  exampleQuery: {
    calls_per_month: "200000",
    cost_per_call_usd: "0.004",
    errors_per_1000: "3.5",
    downtime_minutes: "15",
    budget_monthly_usd: "900",
  },
  outputSchema: { type: "object", properties: { failed_calls: { type: "number" }, error_refund_usd: { type: "number" }, downtime_cost_usd: { type: "number" }, total_incident_cost_usd: { type: "number" }, budget_burn_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_incident_cost_usd", "budget_burn_pct"] },
  outputExample: {
    failed_calls: 700,
    error_refund_usd: 2.8,
    downtime_cost_usd: 750,
    total_incident_cost_usd: 752.8,
    budget_burn_pct: 83.64,
    verdict: "burn_warning",
    money_note: "error budget: incidents eat over half the monthly budget - one bad rollout away from burning it all",
    headline: "burn_warning: 752.80 USD of the 900.00 USD budget burned (83.64%)",
    action: "add a circuit breaker on the costliest failure path and alert on error rate, not just downtime",
  },
  validate(q) {
    const calls_per_month = Number(q?.calls_per_month);
    if (!Number.isFinite(calls_per_month) || calls_per_month < 1) return { ok: false, error: "CALLS_PER_MONTH_INVALID (number >= 1)" };
    const cost_per_call_usd = Number(q.cost_per_call_usd);
    if (!Number.isFinite(cost_per_call_usd) || cost_per_call_usd <= 0) return { ok: false, error: "COST_PER_CALL_USD_INVALID (positive number)" };
    const errors_per_1000 = Number(q.errors_per_1000);
    if (!Number.isFinite(errors_per_1000) || errors_per_1000 < 0 || errors_per_1000 > 1000) return { ok: false, error: "ERRORS_PER_1000_INVALID (number 0-1000)" };
    const downtime_minutes = q.downtime_minutes !== undefined && q.downtime_minutes !== "" ? Number(q.downtime_minutes) : 0;
    if (!Number.isFinite(downtime_minutes) || downtime_minutes < 0) return { ok: false, error: "DOWNTIME_MINUTES_INVALID (number >= 0)" };
    const cost_per_downtime_minute_usd = q.cost_per_downtime_minute_usd !== undefined && q.cost_per_downtime_minute_usd !== "" ? Number(q.cost_per_downtime_minute_usd) : 50;
    if (!Number.isFinite(cost_per_downtime_minute_usd) || cost_per_downtime_minute_usd < 0) return { ok: false, error: "COST_PER_DOWNTIME_MINUTE_USD_INVALID (number >= 0)" };
    const budget_monthly_usd = q.budget_monthly_usd !== undefined && q.budget_monthly_usd !== "" ? Number(q.budget_monthly_usd) : 500;
    if (!Number.isFinite(budget_monthly_usd) || budget_monthly_usd <= 0) return { ok: false, error: "BUDGET_MONTHLY_USD_INVALID (positive number)" };
    return { ok: true, value: { calls_per_month, cost_per_call_usd, errors_per_1000, downtime_minutes, cost_per_downtime_minute_usd, budget_monthly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return errorBudgetCost(w.value);
  },
};

export default errorBudgetCostTool;
