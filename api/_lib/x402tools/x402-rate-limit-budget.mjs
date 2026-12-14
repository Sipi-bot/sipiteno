// x402-rate-limit-budget: agents burn API budgets faster than
// planned and discover the dry wallet mid-task. Check the pace
// before you start: calls the budget affords, days it lasts at
// your rate, and whether your plan's rate limit can even carry
// the schedule. Offline arithmetic. Send budget_usd=,
// call_cost=, calls_per_day=, rate_limit_per_min= (default 60).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-rate-limit-budget-preview.

const r6 = (x) => Math.round(x * 1000000) / 1000000;
const r2 = (x) => Math.round(x * 100) / 100;

export const rateLimitBudgetTool = {
  slug: "x402-rate-limit-budget",
  path: "/api/x402/x402-rate-limit-budget",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Rate Limit Budget",
  tags: ["agents", "budget", "cost"],
  description:
    "Check an agent API budget before the wallet runs dry mid-task: calls it affords, days it lasts at your rate, and whether the plan rate limit can carry the schedule. Offline arithmetic. Send budget_usd=, call_cost=, calls_per_day=, rate_limit_per_min=. $0.002 USDC on Base. Preview at /api/x402/x402-rate-limit-budget-preview.",
  params: {
    budget_usd: { description: "total budget, default 0" },
    call_cost: { description: "cost of one call, default 0" },
    calls_per_day: { description: "planned calls per day" },
    rate_limit_per_min: { description: "plan calls per minute, default 60" },
  },
  required: ["calls_per_day"],
  exampleQuery: { budget_usd: "50", call_cost: "0.01", calls_per_day: "5000", rate_limit_per_min: "60" },
  outputSchema: { type: "object", properties: { days_left: { type: "number" }, "affordable_calls": { "type": "number" }, "spend_per_day_usd": { "type": "number" }, "daily_capacity_calls": { "type": "number" }, "pace_fits": { "type": "boolean" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "affordable_calls": 5000,
      "spend_per_day_usd": 50,
      "days_left": 1,
      "daily_capacity_calls": 86400,
      "pace_fits": true,
      "money_note": "5000 calls/day at 0.01 = 50/day; budget 50 lasts 1 days; limit 60/min carries 86400/day",
      "action": "pace fits: 5000 calls affordable, 1 days left at 50/day"
    },
  validate(q) {
    if (q?.calls_per_day === undefined) return { ok: false, error: "calls_per_day_required" };
    const calls = Number(q.calls_per_day);
    if (!Number.isFinite(calls) || calls <= 0) return { ok: false, error: "calls_per_day_invalid" };
    const budget = Math.max(0, Number(q?.budget_usd) || 0);
    const cost = Math.max(0, Number(q?.call_cost) || 0);
    if (budget > 0 && cost <= 0) return { ok: false, error: "call_cost_required_with_budget" };
    return { ok: true, value: {
      budget, call_cost: cost, calls_per_day: calls,
      rate_limit_per_min: Math.max(1, Number(q?.rate_limit_per_min) || 60),
    } };
  },
  async run(v) {
    const affordable = v.budget > 0 ? Math.floor(v.budget / v.call_cost) : Infinity;
    const spend_per_day = r2(v.calls_per_day * v.call_cost);
    const days_left = v.budget > 0 ? r6(affordable / v.calls_per_day) : Infinity;
    const daily_capacity = v.rate_limit_per_min * 1440;
    const pace_fits = v.calls_per_day <= daily_capacity;
    const verdict = !pace_fits
      ? `rate limit blocks this: plan allows ${daily_capacity} calls/day, you need ${v.calls_per_day}`
      : v.budget === 0
        ? "no budget set: track spend from call one or the wallet learns it first"
        : days_left < 1
          ? `budget dies mid-run: ${affordable} calls affordable, ${spend_per_day}/day pace, under a day left`
          : `pace fits: ${affordable} calls affordable, ${days_left} days left at ${spend_per_day}/day`;
    return { ok: true, result: {
      affordable_calls: affordable === Infinity ? null : affordable,
      spend_per_day_usd: spend_per_day,
      days_left: days_left === Infinity ? null : days_left,
      daily_capacity_calls: daily_capacity,
      pace_fits,
      money_note: `${v.calls_per_day} calls/day at ${v.call_cost} = ${spend_per_day}/day; budget ${v.budget} lasts ${days_left === Infinity ? "unset" : days_left + " days"}; limit ${v.rate_limit_per_min}/min carries ${daily_capacity}/day`,
      action: verdict,
    } };
  },
};
