// x402-pricing-page-teardown-cost: before an agent budgeting CRO spend orders a
// GoodUI-style pricing page layout/anchor teardown test, price it like the CFO
// would - current monthly revenue from trial upgrades at today's anchor, the
// same revenue after the claimed uplift, then net gain once the test cost is
// paid. One call answers "run the teardown now, queue it behind bigger tests,
// or skip it": run_teardown / queue_behind_bigger_tests / skip_test.
// Pure math, no network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function pricingTeardownVerdict(revenue_delta, test_cost_usd) {
  if (revenue_delta >= 3 * test_cost_usd) return "run_teardown";
  if (revenue_delta > 0) return "queue_behind_bigger_tests";
  return "skip_test";
}

export function pricingPageTeardownCost({ monthly_pricing_visitors, visitor_to_trial_pct, trial_to_paid_pct, price_usd, current_upgrade_pct = 10, teardown_uplift_pct = 35, test_cost_usd } = {}) {
  const visitors = Number(monthly_pricing_visitors);
  const trialPct = Number(visitor_to_trial_pct);
  const paidPct = Number(trial_to_paid_pct);
  const price = Number(price_usd);
  const currentPct = Number(current_upgrade_pct);
  const upliftPct = Number(teardown_uplift_pct);
  const testCost = Number(test_cost_usd);

  const trials = r4((visitors * trialPct) / 100);
  const paid_customers = r4((trials * paidPct) / 100);
  const current_upgrades = r4((paid_customers * currentPct) / 100);
  const current_monthly_revenue = r2(current_upgrades * price);

  const upgraded_pct_after = Math.min(100, currentPct * (1 + upliftPct / 100));
  const upgrades_after = r4((paid_customers * upgraded_pct_after) / 100);
  const revenue_after = r2(upgrades_after * price);

  const monthly_revenue_delta = r2(revenue_after - current_monthly_revenue);
  const net_gain_month_one = r2(monthly_revenue_delta - testCost);
  const roi_multiple = testCost > 0 ? r2(monthly_revenue_delta / testCost) : 0;
  const verdict = pricingTeardownVerdict(monthly_revenue_delta, testCost);

  const copy = {
    run_teardown: {
      money_note: "pricing page teardown: the layout/anchor uplift alone repays more than three test budgets in the first month - the existing traffic already funds the experiment, so run it now instead of letting upgrades leak at the old anchor",
      headline: `run_teardown: ${visitors.toLocaleString("en-US")} pricing-page visitors yield ${trials.toLocaleString("en-US")} trials and ${paid_customers.toLocaleString("en-US")} paid customers - uplift ${upliftPct}% moves upgrades ${currentPct}% -> ${upgraded_pct_after}%, revenue ${current_monthly_revenue.toFixed(2)} -> ${revenue_after.toFixed(2)} USD/month (+${monthly_revenue_delta.toFixed(2)}), net +${net_gain_month_one.toFixed(2)} after ${testCost.toFixed(2)} test cost (roi ${roi_multiple.toFixed(2)}x)`,
      action: "ship the layout/anchor test this sprint; keep price-point and packaging tests in the backlog only if this one fails to move the upgrade rate, and re-run at the measured uplift rather than the promised one",
    },
    queue_behind_bigger_tests: {
      money_note: "pricing page teardown: the uplift is directionally positive but the first-month delta cannot carry three test budgets - the same traffic pays more behind a price-point or packaging test, so queue this one and revisit when traffic or upgrade rate grows",
      headline: `queue_behind_bigger_tests: ${visitors.toLocaleString("en-US")} pricing-page visitors yield ${trials.toLocaleString("en-US")} trials and ${paid_customers.toLocaleString("en-US")} paid customers - uplift ${upliftPct}% moves upgrades ${currentPct}% -> ${upgraded_pct_after}%, revenue ${current_monthly_revenue.toFixed(2)} -> ${revenue_after.toFixed(2)} USD/month (+${monthly_revenue_delta.toFixed(2)}), net ${net_gain_month_one >= 0 ? "+" : ""}${net_gain_month_one.toFixed(2)} after ${testCost.toFixed(2)} test cost (roi ${roi_multiple.toFixed(2)}x, under the 3x bar)`,
      action: "keep the teardown brief on file but spend the budget on tests with bigger revenue levers first; re-run this math after each price-point win since the same uplift is worth more at a higher price",
    },
    skip_test: {
      money_note: "pricing page teardown: even the claimed uplift cannot add a cent of first-month revenue past the test cost at this traffic - layout polish is a luxury here, so redirect the budget to acquisition or pricing tests that move the denominator",
      headline: `skip_test: ${visitors.toLocaleString("en-US")} pricing-page visitors yield ${trials.toLocaleString("en-US")} trials and ${paid_customers.toLocaleString("en-US")} paid customers - uplift ${upliftPct}% moves upgrades ${currentPct}% -> ${upgraded_pct_after}%, revenue ${current_monthly_revenue.toFixed(2)} -> ${revenue_after.toFixed(2)} USD/month (+${monthly_revenue_delta.toFixed(2)}), net ${net_gain_month_one >= 0 ? "+" : ""}${net_gain_month_one.toFixed(2)} after ${testCost.toFixed(2)} test cost (roi ${roi_multiple.toFixed(2)}x, delta does not clear zero-plus upside)`,
      action: "skip the layout/anchor test at this traffic; re-run only after visitor volume or the trial-to-paid rate improves enough that the projected delta clears three times the test budget",
    },
  };

  const chosen = copy[verdict];

  return {
    monthly_pricing_visitors: visitors,
    trials,
    paid_customers,
    current_upgrades,
    current_monthly_revenue,
    upgraded_pct_after,
    upgrades_after,
    revenue_after,
    monthly_revenue_delta,
    net_gain_month_one,
    roi_multiple,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const pricingPageTeardownCostTool = {
  slug: "x402-pricing-page-teardown-cost",
  path: "/api/x402/x402-pricing-page-teardown-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Pricing Page Teardown Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-pricing-page-teardown-cost prices a GoodUI-style pricing page layout/anchor test: current monthly upgrade revenue, revenue after the claimed teardown uplift, net gain vs test cost and roi multiple. Verdict run_teardown / queue_behind_bigger_tests / skip_test. Pure math, no network. $0.002 on Base. Params: monthly_pricing_visitors=, visitor_to_trial_pct=, trial_to_paid_pct=, price_usd=, test_cost_usd= (all required), current_upgrade_pct=, teardown_uplift_pct=.",
  params: {
    monthly_pricing_visitors: { description: "unique visitors hitting the pricing page per month, required, integer >= 1" },
    visitor_to_trial_pct: { description: "share of pricing-page visitors who start a trial, in %, required, 0..100" },
    trial_to_paid_pct: { description: "share of trials who become paying customers, in %, required, 0..100" },
    price_usd: { description: "monthly USD price of the upgraded plan the anchor sells, required, > 0" },
    test_cost_usd: { description: "all-in cost of the layout/anchor test (copy, design, tooling) in USD, required, > 0" },
    current_upgrade_pct: { description: "share of paid customers currently on the upgraded plan, in %, default 10" },
    teardown_uplift_pct: { description: "relative upgrade-rate lift the teardown claims, in %, default 35" },
  },
  required: ["monthly_pricing_visitors", "visitor_to_trial_pct", "trial_to_paid_pct", "price_usd", "test_cost_usd"],
  exampleQuery: {
    monthly_pricing_visitors: "20000",
    visitor_to_trial_pct: "12",
    trial_to_paid_pct: "25",
    price_usd: "29",
    test_cost_usd: "200",
    current_upgrade_pct: "10",
    teardown_uplift_pct: "35",
  },
  outputSchema: {
    type: "object",
    properties: {
      monthly_pricing_visitors: { type: "number" },
      trials: { type: "number" },
      paid_customers: { type: "number" },
      current_upgrades: { type: "number" },
      current_monthly_revenue: { type: "number" },
      upgraded_pct_after: { type: "number" },
      upgrades_after: { type: "number" },
      revenue_after: { type: "number" },
      monthly_revenue_delta: { type: "number" },
      net_gain_month_one: { type: "number" },
      roi_multiple: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["monthly_pricing_visitors", "trials", "paid_customers", "current_upgrades", "current_monthly_revenue", "upgraded_pct_after", "upgrades_after", "revenue_after", "monthly_revenue_delta", "net_gain_month_one", "roi_multiple", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "monthly_pricing_visitors": 20000,
      "trials": 2400,
      "paid_customers": 600,
      "current_upgrades": 60,
      "current_monthly_revenue": 1740,
      "upgraded_pct_after": 13.5,
      "upgrades_after": 81,
      "revenue_after": 2349,
      "monthly_revenue_delta": 609,
      "net_gain_month_one": 409,
      "roi_multiple": 3.05,
      "verdict": "run_teardown",
      "money_note": "pricing page teardown: the layout/anchor uplift alone repays more than three test budgets in the first month - the existing traffic already funds the experiment, so run it now instead of letting upgrades leak at the old anchor",
      "headline": "run_teardown: 20,000 pricing-page visitors yield 2,400 trials and 600 paid customers - uplift 35% moves upgrades 10% -> 13.5%, revenue 1740.00 -> 2349.00 USD/month (+609.00), net +409.00 after 200.00 test cost (roi 3.05x)",
      "action": "ship the layout/anchor test this sprint; keep price-point and packaging tests in the backlog only if this one fails to move the upgrade rate, and re-run at the measured uplift rather than the promised one"
    },
  validate(q) {
    if (q?.monthly_pricing_visitors === undefined || String(q.monthly_pricing_visitors).trim() === "") return { ok: false, error: "MONTHLY_PRICING_VISITORS_REQUIRED" };
    const visitors = Number(q.monthly_pricing_visitors);
    if (!Number.isInteger(visitors) || visitors < 1) return { ok: false, error: "MONTHLY_PRICING_VISITORS_INVALID (INTEGER >= 1)" };
    if (q?.visitor_to_trial_pct === undefined || String(q.visitor_to_trial_pct).trim() === "") return { ok: false, error: "VISITOR_TO_TRIAL_PCT_REQUIRED" };
    const trialPct = Number(q.visitor_to_trial_pct);
    if (!Number.isFinite(trialPct) || trialPct < 0 || trialPct > 100) return { ok: false, error: "VISITOR_TO_TRIAL_PCT_INVALID (NUMBER 0..100)" };
    if (q?.trial_to_paid_pct === undefined || String(q.trial_to_paid_pct).trim() === "") return { ok: false, error: "TRIAL_TO_PAID_PCT_REQUIRED" };
    const paidPct = Number(q.trial_to_paid_pct);
    if (!Number.isFinite(paidPct) || paidPct < 0 || paidPct > 100) return { ok: false, error: "TRIAL_TO_PAID_PCT_INVALID (NUMBER 0..100)" };
    if (q?.price_usd === undefined || String(q.price_usd).trim() === "") return { ok: false, error: "PRICE_USD_REQUIRED" };
    const price = Number(q.price_usd);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "PRICE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.test_cost_usd === undefined || String(q.test_cost_usd).trim() === "") return { ok: false, error: "TEST_COST_USD_REQUIRED" };
    const testCost = Number(q.test_cost_usd);
    if (!Number.isFinite(testCost) || testCost <= 0) return { ok: false, error: "TEST_COST_USD_INVALID (POSITIVE NUMBER)" };
    const currentRaw = q.current_upgrade_pct;
    if (currentRaw !== undefined && String(currentRaw).trim() !== "") {
      const current = Number(currentRaw);
      if (!Number.isFinite(current) || current < 0 || current > 100) return { ok: false, error: "CURRENT_UPGRADE_PCT_INVALID (NUMBER 0..100)" };
    }
    const upliftRaw = q.teardown_uplift_pct;
    if (upliftRaw !== undefined && String(upliftRaw).trim() !== "") {
      const uplift = Number(upliftRaw);
      if (!Number.isFinite(uplift) || uplift < 0) return { ok: false, error: "TEARDOWN_UPLIFT_PCT_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      monthly_pricing_visitors: visitors,
      visitor_to_trial_pct: trialPct,
      trial_to_paid_pct: paidPct,
      price_usd: price,
      test_cost_usd: testCost,
      current_upgrade_pct: currentRaw === undefined || String(currentRaw).trim() === "" ? 10 : Number(currentRaw),
      teardown_uplift_pct: upliftRaw === undefined || String(upliftRaw).trim() === "" ? 35 : Number(upliftRaw),
    } };
  },
  async run(v) {
    return pricingPageTeardownCost(v);
  },
};

export default pricingPageTeardownCostTool;
