// x402-retry-budget: agents retry failures until the wallet
// is empty. Given a call cost, a success rate and a total
// budget, this tool says how many retries fit, the odds the
// whole job succeeds, and the expected spend, compared with
// retrying forever. Offline arithmetic. Send call_cost=,
// success_rate= (0..1), budget=, retries= (optional cap).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-retry-budget-preview.

export const retryBudgetTool = {
  slug: "x402-retry-budget",
  path: "/api/x402/x402-retry-budget",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Retry Budget",
  tags: ["agents", "cost", "reliability"],
  description:
    "Retry budget for agent jobs: given call cost, success rate and total budget, returns how many retries fit, the odds the job lands, and expected spend, with a recommended cap. Offline arithmetic. Send call_cost=, success_rate=, budget=. $0.002 USDC on Base. Preview at /api/x402/x402-retry-budget-preview.",
  params: {
    call_cost: { description: "cost per attempt (currency units), default 0.002" },
    success_rate: { description: "per-attempt success chance, 0..1, default 0.8" },
    budget: { description: "total budget for the job (currency units), default 0.05" },
    retries: { description: "retry cap to check, optional" },
  },
  required: ["success_rate"],
  exampleQuery: { call_cost: "0.002", success_rate: "0.8", budget: "0.05" },
  outputSchema: { type: "object", properties: { recommended_retries: { type: "integer" }, "call_cost": { "type": "number" }, "success_rate": { "type": "number" }, "budget": { "type": "number" }, "attempts_by_budget": { "type": "number" }, "attempts_for_98pct": { "type": "number" }, "odds_at_recommended": { "type": "number" }, "expected_attempts": { "type": "number" }, "expected_spend": { "type": "number" }, "budget_headroom": { "type": "number" }, "cap_verdict": { "type": ["string", "null"] }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "call_cost": 0.002,
      "success_rate": 0.8,
      "budget": 0.05,
      "attempts_by_budget": 25,
      "recommended_retries": 3,
      "attempts_for_98pct": 4,
      "odds_at_recommended": 100,
      "expected_attempts": 1.25,
      "expected_spend": 0.0025,
      "budget_headroom": 0.0475,
      "cap_verdict": null,
      "money_note": "at 80% success a job lands after ~1.3 attempts on average, about 0.0025 per landing attempt; the budget fits 25 attempts",
      "action": "retry up to 3 times, stop and alert when the cap or the budget hits"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.success_rate === undefined) return { ok: false, error: "success_rate_required" };
    return { ok: true, value: {
      call_cost: Math.max(0.0001, num(q?.call_cost, 0.002, 0.0001, 1000)),
      success_rate: Math.min(1, Math.max(0.01, num(q.success_rate, 0.8, 0.01, 1))),
      budget: Math.max(0.0002, num(q?.budget, 0.05, 0.0002, 10000)),
      retries: q?.retries !== undefined ? Math.floor(Math.max(0, num(q.retries, 0, 0, 1000))) : null,
    } };
  },
  async run(v) {
    const max_by_budget = Math.max(0, Math.floor(v.budget / v.call_cost));
    const recommended = Math.min(max_by_budget, Math.max(2, Math.ceil(Math.log(0.02) / Math.log(1 - v.success_rate))));
    const fit = Math.max(1, Math.ceil(Math.log(0.02) / Math.log(1 - v.success_rate)) + 1);
    const odds = 1 - Math.pow(1 - v.success_rate, fit);
    const expected_attempts = 1 / v.success_rate;
    const spend = Math.round(expected_attempts * v.call_cost * 100000) / 100000;
    const capped_odds = v.retries !== null ? 1 - Math.pow(1 - v.success_rate, v.retries + 1) : null;
    const cap_verdict = v.retries === null ? null
      : v.retries + 1 > max_by_budget
        ? `cap of ${v.retries} retries cannot fit the budget: ${max_by_budget} attempts max`
        : v.retries + 1 >= fit
          ? `cap of ${v.retries} retries is enough: ${Math.round(capped_odds * 100)}% chance to land`
          : `cap of ${v.retries} retries leaves only ${Math.round(capped_odds * 100)}% chance; ${fit - 1} retries would reach ${Math.round(odds * 100)}%`;
    return { ok: true, result: {
      call_cost: v.call_cost,
      success_rate: v.success_rate,
      budget: v.budget,
      attempts_by_budget: max_by_budget,
      recommended_retries: recommended,
      attempts_for_98pct: fit,
      odds_at_recommended: Math.round((1 - Math.pow(1 - v.success_rate, recommended + 1)) * 100),
      expected_attempts: Math.round(expected_attempts * 100) / 100,
      expected_spend: spend,
      budget_headroom: Math.round((v.budget - spend) * 100000) / 100000,
      cap_verdict,
      money_note: `at ${Math.round(v.success_rate * 100)}% success a job lands after ~${Math.round(expected_attempts * 10) / 10} attempts on average, about ${spend} per landing attempt; the budget fits ${max_by_budget} attempts`,
      action: `retry up to ${recommended} times, stop and alert when the cap or the budget hits`,
    } };
  },
};
