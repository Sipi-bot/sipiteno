// x402-abtest-runtime-cost: before an agent burns traffic on an A/B test,
// price the runtime - sample size per variant, days to significance, and the
// opportunity cost of visitors landing on losing variants against baseline
// monthly revenue. The experiment is free to RUN but its losers' traffic is
// dead conversions. One call answers "how long and how much": test_worth_it /
// skip_test / shorten_test. Optimizely/VWO runtime economics in one call.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function abtestVerdict(cost_pct, days) {
  if (cost_pct <= 20 && days <= 30) return "test_worth_it";
  if (cost_pct > 50) return "skip_test";
  if (days > 30) return "shorten_test";
  return "borderline";
}

export function abtestCost({ monthly_visitors, baseline_conversion_pct, mde_pct_relative, variants = 2, revenue_per_conversion_usd = 50 } = {}) {
  const visitors = Number(monthly_visitors);
  const base = Number(baseline_conversion_pct) / 100;
  const mde = Number(mde_pct_relative);
  const arms = Number(variants) || 2;
  const revRaw = Number(revenue_per_conversion_usd);
  const rev = Number.isFinite(revRaw) ? revRaw : 50;

  // standard quick sample formula: 16 * p(1-p) / (p*MDE)^2, per variant
  const nRaw = (16 * (base * (1 - base))) / Math.pow(base * mde / 100, 2);
  const n_per_variant = Math.ceil(nRaw);
  const daily = visitors / 30;
  const days = Math.ceil((n_per_variant * arms) / daily);

  // half the non-control traffic sees losers - that is dead conversions
  const opportunityCostRaw = daily * days * base * rev * ((arms - 1) / arms) * 0.5;
  const opportunity_cost_usd = r2(opportunityCostRaw);
  const baseline_monthly_revenue_usd = r2(visitors * base * rev);
  const cost_pct = baseline_monthly_revenue_usd > 0 ? r2((opportunityCostRaw / (visitors * base * rev)) * 100) : -1;
  const verdict = abtestVerdict(cost_pct, days);

  const pctLabel = cost_pct === -1 ? "no conversion revenue given yet" : `${cost_pct}% of baseline monthly revenue`;
  const copy = {
    test_worth_it: {
      money_note: "abtest cost: the runtime drag is small next to baseline revenue and the test lands inside 30 days - run it; the losers' share of traffic is the price of a real answer",
      headline: `test_worth_it: ${days} days, ${n_per_variant} visitors per variant, opportunity cost ${opportunity_cost_usd} USD (${pctLabel}) - run it`,
      action: "run the full test to significance; re-run after launch to confirm the winner's lift still beats the tooling spend",
    },
    skip_test: {
      money_note: "abtest cost: the losing variants would burn more than half a month of baseline revenue to reach significance - the experiment costs more than the information is worth at this traffic level",
      headline: `skip_test: ${opportunity_cost_usd} USD opportunity cost is ${pctLabel} - the test outruns the prize`,
      action: "skip the test - ship the baseline, accumulate traffic or revenue first, and re-run when the opportunity cost drops under half a month of revenue",
    },
    shorten_test: {
      money_note: "abtest cost: the sample math says this test drags past a month - that is months of dead conversions on losing variants before you learn anything",
      headline: `shorten_test: ${days} days at ${pctLabel} - the test outruns the calendar`,
      action: "raise the minimum detectable effect, cut variants, or accept more risk per arm to pull days under 30 before spending the traffic",
    },
    borderline: {
      money_note: "abtest cost: the drag sits between a fifth and half of monthly baseline revenue - survivable but not free; the losers' traffic pays for your answer",
      headline: `borderline: ${opportunity_cost_usd} USD opportunity cost is ${pctLabel}, ${days} days - workable, not cheap`,
      action: "run only if the expected lift is strategic; otherwise widen MDE or drop a variant to cut n_per_variant before committing traffic",
    },
  };

  return {
    n_per_variant,
    days,
    opportunity_cost_usd,
    baseline_monthly_revenue_usd,
    cost_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const abtestCostTool = {
  slug: "x402-abtest-runtime-cost",
  path: "/api/x402/x402-abtest-runtime-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno A/B Test Runtime Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 abtest runtime cost calculator: Before an agent burns traffic on an A/B test, x402-abtest-runtime-cost prices the runtime: n per variant, days to significance, opportunity cost of visitors landing on losing variants vs baseline revenue. Optimizely/VWO economics in one call. Returns n_per_variant, days, opportunity_cost_usd, test_worth_it / skip_test / shorten_test. Pure math, no network. $0.002 on Base. Params: monthly_visitors=, baseline_conversion_pct=, mde_pct_relative= (required), variants=, revenue_per_conversion_usd=.",
  params: {
    monthly_visitors: { description: "monthly visitors to the surface under test, required, integer >= 1" },
    baseline_conversion_pct: { description: "baseline conversion rate in %, required, number > 0 and <= 100" },
    mde_pct_relative: { description: "minimum detectable effect in relative %, required, number > 0" },
    variants: { description: "total variants incl control, default 2, integer >= 2" },
    revenue_per_conversion_usd: { description: "USD value per conversion, default 50" },
  },
  required: ["monthly_visitors", "baseline_conversion_pct", "mde_pct_relative"],
  exampleQuery: {
    monthly_visitors: "30000",
    baseline_conversion_pct: "2.5",
    mde_pct_relative: "10",
    variants: "2",
    revenue_per_conversion_usd: "50",
  },
  outputSchema: {
    type: "object",
    properties: {
      n_per_variant: { type: "number" },
      days: { type: "number" },
      opportunity_cost_usd: { type: "number" },
      baseline_monthly_revenue_usd: { type: "number" },
      cost_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["n_per_variant", "days", "opportunity_cost_usd", "baseline_monthly_revenue_usd", "cost_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "n_per_variant": 62400,
      "days": 125,
      "opportunity_cost_usd": 39062.5,
      "baseline_monthly_revenue_usd": 37500,
      "cost_pct": 104.17,
      "verdict": "skip_test",
      "money_note": "abtest cost: the losing variants would burn more than half a month of baseline revenue to reach significance - the experiment costs more than the information is worth at this traffic level",
      "headline": "skip_test: 39062.5 USD opportunity cost is 104.17% of baseline monthly revenue - the test outruns the prize",
      "action": "skip the test - ship the baseline, accumulate traffic or revenue first, and re-run when the opportunity cost drops under half a month of revenue"
    },
  validate(q) {
    if (q?.monthly_visitors === undefined || String(q.monthly_visitors).trim() === "") return { ok: false, error: "MONTHLY_VISITORS_REQUIRED" };
    const visitors = Number(q.monthly_visitors);
    if (!Number.isInteger(visitors) || visitors < 1) return { ok: false, error: "MONTHLY_VISITORS_INVALID (INTEGER >= 1)" };
    if (q.baseline_conversion_pct === undefined || String(q.baseline_conversion_pct).trim() === "") return { ok: false, error: "BASELINE_CONVERSION_PCT_REQUIRED" };
    const baseline = Number(q.baseline_conversion_pct);
    if (!Number.isFinite(baseline) || baseline <= 0 || baseline > 100) return { ok: false, error: "BASELINE_CONVERSION_PCT_INVALID (NUMBER > 0 AND <= 100)" };
    if (q.mde_pct_relative === undefined || String(q.mde_pct_relative).trim() === "") return { ok: false, error: "MDE_PCT_RELATIVE_REQUIRED" };
    const mde = Number(q.mde_pct_relative);
    if (!Number.isFinite(mde) || mde <= 0) return { ok: false, error: "MDE_PCT_RELATIVE_INVALID (POSITIVE NUMBER)" };
    const variantsRaw = q.variants;
    if (variantsRaw !== undefined && String(variantsRaw).trim() !== "") {
      const arms = Number(variantsRaw);
      if (!Number.isInteger(arms) || arms < 2) return { ok: false, error: "VARIANTS_INVALID (INTEGER >= 2)" };
    }
    const revRaw = q.revenue_per_conversion_usd;
    if (revRaw !== undefined && String(revRaw).trim() !== "") {
      const rev = Number(revRaw);
      if (!Number.isFinite(rev) || rev < 0) return { ok: false, error: "REVENUE_PER_CONVERSION_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_visitors: visitors,
      baseline_conversion_pct: baseline,
      mde_pct_relative: mde,
      variants: variantsRaw === undefined || String(variantsRaw).trim() === "" ? 2 : Number(variantsRaw),
      revenue_per_conversion_usd: revRaw === undefined || String(revRaw).trim() === "" ? 50 : Number(revRaw),
    } };
  },
  async run(v) {
    return abtestCost(v);
  },
};

export default abtestCostTool;
