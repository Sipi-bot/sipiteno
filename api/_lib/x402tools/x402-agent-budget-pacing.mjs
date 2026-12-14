// x402-agent-budget-pacing: pacing guard for an agent's x402 spend. Split a
// budget across a plan window of mixed call prices: cheap (probe/check) and
// expensive (heavy) calls. Gives the safe daily call allowance for each tier,
// the day the budget runs dry, and verdicts: paced / squeezed / insolvent.
// Offline arithmetic, no wallet lookup. Send budget_usdc=, days=,
// cheap_calls_per_day=, cheap_price_usd=, heavy_calls_per_day=,
// heavy_price_usd=. $0.002 USDC on Base.
// Preview at /api/x402/x402-agent-budget-pacing-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const agentBudgetPacingTool = {
  slug: "x402-agent-budget-pacing",
  path: "/api/x402/x402-agent-budget-pacing",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Budget Pacing",
  tags: ["agent-tools", "economics", "ai-agents"],
  description:
    "x402-agent-budget-pacing Agent budget pacing: split an agent's x402 budget across a plan window of cheap probe calls and expensive heavy calls. Safe daily call allowance per tier, the day the budget runs dry, verdicts: paced / squeezed / insolvent. Send budget_usdc=, days=, cheap_calls_per_day=, cheap_price_usd=, heavy_calls_per_day=, heavy_price_usd=. $0.002 on Base. Preview at the -preview URL.",
  params: {
    budget_usdc: { description: "total budget the agent may spend, USDC" },
    days: { description: "plan window, days, whole number" },
    cheap_calls_per_day: { description: "planned cheap calls per day, whole number" },
    cheap_price_usd: { description: "price of a cheap call, USDC" },
    heavy_calls_per_day: { description: "planned heavy calls per day, whole number" },
    heavy_price_usd: { description: "price of a heavy call, USDC" },
  },
  required: ["budget_usdc", "days", "cheap_calls_per_day", "cheap_price_usd", "heavy_calls_per_day", "heavy_price_usd"],
  exampleQuery: { budget_usdc: "50", days: "30", cheap_calls_per_day: "200", cheap_price_usd: "0.002", heavy_calls_per_day: "5", heavy_price_usd: "0.5" },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, "daily_burn_usd": { "type": "number" }, "plan_cost_usd": { "type": "number" }, "budget_usd": { "type": "number" }, "burn_ratio": { "type": "number" }, "dry_day": { "type": "number" }, "safe_cheap_calls_per_day": { "type": "number" }, "safe_heavy_calls_per_day": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "verdict": "insolvent",
      "daily_burn_usd": 2.9,
      "plan_cost_usd": 87,
      "budget_usd": 50,
      "burn_ratio": 1.74,
      "dry_day": 17,
      "safe_cheap_calls_per_day": 0,
      "safe_heavy_calls_per_day": 2,
      "money_note": "budget $50; window 30d; daily burn cheap 200 x $0.002 + heavy 5 x $0.5 = $2.9; plan cost $87; burn ratio 1.74; dry by day 17; safe allowance 0 cheap or 2 heavy calls per day; verdict insolvent",
      "headline": "insolvent: plan burns $2.9/day, 1.7x the budget, dry by day 17 of 30",
      "action": "halve the plan: keep only 0 cheap calls per day and drop heavy calls to 2, or the agent must top up $37 to run this at all"
    },
  validate(q) {
    const out = {};
    for (const k of ["budget_usdc", "days", "cheap_calls_per_day", "cheap_price_usd", "heavy_calls_per_day", "heavy_price_usd"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v)) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (out.budget_usdc <= 0 || out.budget_usdc > 1e9) return { ok: false, error: "budget_usdc_invalid" };
    if (!Number.isInteger(out.days) || out.days < 1 || out.days > 365) return { ok: false, error: "days_invalid" };
    for (const [k, max] of [["cheap_calls_per_day", 1e6], ["heavy_calls_per_day", 1e6]]) {
      if (!Number.isInteger(out[k]) || out[k] < 0 || out[k] > max) return { ok: false, error: `${k}_invalid` };
    }
    if (out.cheap_price_usd <= 0 || out.cheap_price_usd > 1000) return { ok: false, error: "cheap_price_usd_invalid" };
    if (out.heavy_price_usd <= 0 || out.heavy_price_usd > 1000) return { ok: false, error: "heavy_price_usd_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const dayCost = r4(v.cheap_calls_per_day * v.cheap_price_usd + v.heavy_calls_per_day * v.heavy_price_usd);
    const planCost = r4(dayCost * v.days);
    const burnRatio = planCost / v.budget_usdc;
    const dryDay = dayCost > 0 ? Math.min(v.days, Math.floor(v.budget_usdc / dayCost)) : v.days;
    const safeCheap = Math.floor((v.budget_usdc / v.days - v.heavy_calls_per_day * v.heavy_price_usd) / v.cheap_price_usd);
    const safeHeavy = Math.floor((v.budget_usdc / v.days - v.cheap_calls_per_day * v.cheap_price_usd) / v.heavy_price_usd);
    let verdict, headline, action;
    if (burnRatio <= 1) {
      const leftover = r2(v.budget_usdc - planCost);
      verdict = "paced";
      headline = `paced: plan burns $${dayCost}/day, $${planCost} over ${v.days} days, inside the $${v.budget_usdc} budget with $${leftover} left`;
      action = `run the plan as-is; the $${leftover} buffer absorbs about ${Math.floor(leftover / v.heavy_price_usd)} extra heavy calls or ${Math.floor(leftover / v.cheap_price_usd)} extra cheap calls if a provider reprices`;
    } else if (burnRatio <= 1.5) {
      verdict = "squeezed";
      headline = `squeezed: plan needs $${planCost} but the budget is $${v.budget_usdc}, dry by day ${dryDay} of ${v.days}`;
      action = `cut to ${Math.max(0, safeCheap)} cheap or ${Math.max(0, safeHeavy)} heavy calls per day to fit $${v.budget_usdc} across ${v.days} days, or top up $${r2(planCost - v.budget_usdc)} before day ${dryDay}`;
    } else {
      verdict = "insolvent";
      headline = `insolvent: plan burns $${dayCost}/day, ${Math.round(burnRatio * 10) / 10}x the budget, dry by day ${dryDay} of ${v.days}`;
      action = `halve the plan: keep only ${Math.max(0, safeCheap)} cheap calls per day and drop heavy calls to ${Math.max(0, safeHeavy)}, or the agent must top up $${r2(planCost - v.budget_usdc)} to run this at all`;
    }
    return { ok: true, result: {
      verdict,
      daily_burn_usd: dayCost,
      plan_cost_usd: planCost,
      budget_usd: v.budget_usdc,
      burn_ratio: Math.round(burnRatio * 100) / 100,
      dry_day: dryDay,
      safe_cheap_calls_per_day: Math.max(0, safeCheap),
      safe_heavy_calls_per_day: Math.max(0, safeHeavy),
      money_note: `budget $${v.budget_usdc}; window ${v.days}d; daily burn cheap ${v.cheap_calls_per_day} x $${v.cheap_price_usd} + heavy ${v.heavy_calls_per_day} x $${v.heavy_price_usd} = $${dayCost}; plan cost $${planCost}; burn ratio ${Math.round(burnRatio * 100) / 100}; dry by day ${dryDay}; safe allowance ${Math.max(0, safeCheap)} cheap or ${Math.max(0, safeHeavy)} heavy calls per day; verdict ${verdict}`,
      headline,
      action,
    } };
  },
};
