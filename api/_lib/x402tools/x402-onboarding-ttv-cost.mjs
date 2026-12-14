// x402-onboarding-ttv-cost: before a team spends engineering weeks rebuilding
// onboarding, price what slow time-to-value is already costing - the share of
// new signups that churn before activation at the current TTV, the monthly and
// annual revenue that burns, what a TTV cut recovers at the projected
// churn-after number, and payback months on the project cost. One call answers
// "fund the rebuild, rent a concierge fix, or leave the flow":
// fund_rebuild / fix_concierge / leave_flow. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function onboardingPaybackVerdict(payback_months, revenue_recovered_monthly) {
  if (!(revenue_recovered_monthly > 0)) return "leave_flow";
  if (payback_months <= 4) return "fund_rebuild";
  if (payback_months <= 9) return "fix_concierge";
  return "leave_flow";
}

export function onboardingTtvCost({ new_signups_monthly, price_usd, current_ttv_days, churn_before_activation_pct, engineer_days_usd, ttv_reduction_days, churn_after_reduction_pct } = {}) {
  const signups = Number(new_signups_monthly);
  const price = Number(price_usd);
  const ttv = Number(current_ttv_days) || 7;
  const before = Number(churn_before_activation_pct) || 0;
  const cost = Number(engineer_days_usd) || 20000;
  const cut = Number(ttv_reduction_days) || 0;
  const after = Number(churn_after_reduction_pct) || 0;

  const ttv_after_days = r2(Math.max(ttv - cut, 0));
  const signups_churning_monthly = r2((signups * before) / 100);
  const revenue_lost_monthly = r2(signups_churning_monthly * price);
  const revenue_lost_annual = r2(revenue_lost_monthly * 12);
  const signups_recovered_monthly = r2(Math.max((signups * (before - after)) / 100, 0));
  const revenue_recovered_monthly = r2(signups_recovered_monthly * price);
  const payback_months = revenue_recovered_monthly > 0 ? r2(cost / revenue_recovered_monthly) : 0;
  const verdict = onboardingPaybackVerdict(payback_months, revenue_recovered_monthly);

  const headlineCore = `${signups.toLocaleString("en-US")} signups/month, ${signups_churning_monthly} churn pre-activation at ${before}% - ${revenue_lost_monthly.toFixed(2)} USD/month (${revenue_lost_annual.toFixed(2)} USD annual) lost - cutting TTV ${ttv} to ${ttv_after_days} days drops churn to ${after}%`;

  const copy = {
    fund_rebuild: {
      money_note: "onboarding ttv cost: the TTV cut recovers enough pre-activation revenue to pay back the engineering spend in under 4 months - on CFO math this is a funded rebuild, not a nice-to-have",
      headline: `fund_rebuild: ${headlineCore}, recovering ${revenue_recovered_monthly.toFixed(2)} USD/month - payback ${payback_months.toFixed(2)} months (inside 4)`,
      action: "fund the rebuild now; hold the team to the modeled churn-after number next quarter and re-run this tool with actuals to confirm payback held",
    },
    fix_concierge: {
      money_note: "onboarding ttv cost: the rebuild pays back inside 9 months but not inside 4 - before committing engineering months, rent the fix: concierge onboarding or guided setup captures most of the recovered revenue at a fraction of the project cost",
      headline: `fix_concierge: ${headlineCore}, recovering ${revenue_recovered_monthly.toFixed(2)} USD/month - payback ${payback_months.toFixed(2)} months (inside 9)`,
      action: "run white-glove or guided onboarding for new signups this quarter, ship the smallest flow fix first, and re-run with measured churn to justify the full rebuild",
    },
    leave_flow: revenue_recovered_monthly <= 0
      ? {
          money_note: "onboarding ttv cost: the modeled churn lift is zero or negative - the flow is not the leak, or the projected cut will not move activation, so no engineering spend clears payback",
          headline: `leave_flow: ${headlineCore}, churn lift ${signups_recovered_monthly} signups/month - no recovered revenue, no payback to bank`,
          action: "leave the flow as-is; attack activation with lifecycle emails, in-app checklists or pricing tests first, and re-run only if churn-before-activation measurably moves",
        }
      : {
          money_note: "onboarding ttv cost: even with the churn lift, payback runs past 9 months - the rebuild cannot clear the hurdle rate, so leave the flow and spend on cheaper activation levers",
          headline: `leave_flow: ${headlineCore}, recovering ${revenue_recovered_monthly.toFixed(2)} USD/month - payback ${payback_months.toFixed(2)} months (past the 9-month hurdle)`,
          action: "leave the flow as-is; attack activation with lifecycle emails, in-app checklists or pricing tests first, and re-run only if the project cost drops or the churn lift widens",
        },
  };

  const chosen = copy[verdict];

  return {
    signups_churning_monthly,
    revenue_lost_monthly,
    revenue_lost_annual,
    signups_recovered_monthly,
    revenue_recovered_monthly,
    ttv_after_days,
    payback_months,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const onboardingTtvCostTool = {
  slug: "x402-onboarding-ttv-cost",
  path: "/api/x402/x402-onboarding-ttv-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Onboarding TTV Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-onboarding-ttv-cost prices what slow time-to-value costs in pre-activation churn: signups churning before activation, monthly and annual revenue lost, revenue recovered by a TTV cut, payback months on the rebuild cost. Verdict fund_rebuild / fix_concierge / leave_flow. Pure math, no network. $0.002 on Base. Params: new_signups_monthly= (required), price_usd= (required), current_ttv_days=, churn_before_activation_pct=, engineer_days_usd=, ttv_reduction_days=, churn_after_reduction_pct=.",
  params: {
    new_signups_monthly: { description: "new signups per month, required, integer >= 1" },
    price_usd: { description: "subscription price per signup per month in USD, required, > 0" },
    current_ttv_days: { description: "current time-to-value in days from signup to activation, default 7" },
    churn_before_activation_pct: { description: "share of signups that churn before activating at the current TTV, in %, default 20" },
    engineer_days_usd: { description: "fully loaded cost of the onboarding rebuild project in USD, default 20000" },
    ttv_reduction_days: { description: "days the rebuild is projected to cut off TTV, >= 0, default 3" },
    churn_after_reduction_pct: { description: "projected share still churning before activation after the cut, in %, default 10" },
  },
  required: ["new_signups_monthly", "price_usd"],
  exampleQuery: {
    new_signups_monthly: "800",
    price_usd: "59",
    current_ttv_days: "14",
    churn_before_activation_pct: "30",
    engineer_days_usd: "25000",
    ttv_reduction_days: "7",
    churn_after_reduction_pct: "12",
  },
  outputSchema: {
    type: "object",
    properties: {
      signups_churning_monthly: { type: "number" },
      revenue_lost_monthly: { type: "number" },
      revenue_lost_annual: { type: "number" },
      signups_recovered_monthly: { type: "number" },
      revenue_recovered_monthly: { type: "number" },
      ttv_after_days: { type: "number" },
      payback_months: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["signups_churning_monthly", "revenue_lost_monthly", "revenue_lost_annual", "signups_recovered_monthly", "revenue_recovered_monthly", "ttv_after_days", "payback_months", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "signups_churning_monthly": 240,
      "revenue_lost_monthly": 14160,
      "revenue_lost_annual": 169920,
      "signups_recovered_monthly": 144,
      "revenue_recovered_monthly": 8496,
      "ttv_after_days": 7,
      "payback_months": 2.94,
      "verdict": "fund_rebuild",
      "money_note": "onboarding ttv cost: the TTV cut recovers enough pre-activation revenue to pay back the engineering spend in under 4 months - on CFO math this is a funded rebuild, not a nice-to-have",
      "headline": "fund_rebuild: 800 signups/month, 240 churn pre-activation at 30% - 14160.00 USD/month (169920.00 USD annual) lost - cutting TTV 14 to 7 days drops churn to 12%, recovering 8496.00 USD/month - payback 2.94 months (inside 4)",
      "action": "fund the rebuild now; hold the team to the modeled churn-after number next quarter and re-run this tool with actuals to confirm payback held"
    },
  validate(q) {
    if (q?.new_signups_monthly === undefined || String(q.new_signups_monthly).trim() === "") return { ok: false, error: "NEW_SIGNUPS_MONTHLY_REQUIRED" };
    const signups = Number(q.new_signups_monthly);
    if (!Number.isInteger(signups) || signups < 1) return { ok: false, error: "NEW_SIGNUPS_MONTHLY_INVALID (INTEGER >= 1)" };
    if (q?.price_usd === undefined || String(q.price_usd).trim() === "") return { ok: false, error: "PRICE_USD_REQUIRED" };
    const price = Number(q.price_usd);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "PRICE_USD_INVALID (POSITIVE NUMBER)" };
    const ttvRaw = q.current_ttv_days;
    if (ttvRaw !== undefined && String(ttvRaw).trim() !== "") {
      const ttv = Number(ttvRaw);
      if (!Number.isFinite(ttv) || ttv <= 0) return { ok: false, error: "CURRENT_TTV_DAYS_INVALID (POSITIVE NUMBER)" };
    }
    const beforeRaw = q.churn_before_activation_pct;
    if (beforeRaw !== undefined && String(beforeRaw).trim() !== "") {
      const before = Number(beforeRaw);
      if (!Number.isFinite(before) || before < 0 || before > 100) return { ok: false, error: "CHURN_BEFORE_ACTIVATION_PCT_INVALID (NUMBER 0..100)" };
    }
    const costRaw = q.engineer_days_usd;
    if (costRaw !== undefined && String(costRaw).trim() !== "") {
      const cost = Number(costRaw);
      if (!Number.isFinite(cost) || cost <= 0) return { ok: false, error: "ENGINEER_DAYS_USD_INVALID (POSITIVE NUMBER)" };
    }
    const ttv = ttvRaw === undefined || String(ttvRaw).trim() === "" ? 7 : Number(ttvRaw);
    const cutRaw = q.ttv_reduction_days;
    if (cutRaw !== undefined && String(cutRaw).trim() !== "") {
      const cut = Number(cutRaw);
      if (!Number.isFinite(cut) || cut < 0) return { ok: false, error: "TTV_REDUCTION_DAYS_INVALID (NON-NEGATIVE NUMBER)" };
      if (cut > ttv) return { ok: false, error: "TTV_REDUCTION_DAYS_INVALID (CANNOT EXCEED CURRENT_TTV_DAYS)" };
    }
    const afterRaw = q.churn_after_reduction_pct;
    if (afterRaw !== undefined && String(afterRaw).trim() !== "") {
      const after = Number(afterRaw);
      if (!Number.isFinite(after) || after < 0 || after > 100) return { ok: false, error: "CHURN_AFTER_REDUCTION_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      new_signups_monthly: signups,
      price_usd: price,
      current_ttv_days: ttv,
      churn_before_activation_pct: beforeRaw === undefined || String(beforeRaw).trim() === "" ? 20 : Number(beforeRaw),
      engineer_days_usd: costRaw === undefined || String(costRaw).trim() === "" ? 20000 : Number(costRaw),
      ttv_reduction_days: cutRaw === undefined || String(cutRaw).trim() === "" ? 3 : Number(cutRaw),
      churn_after_reduction_pct: afterRaw === undefined || String(afterRaw).trim() === "" ? 10 : Number(afterRaw),
    } };
  },
  async run(v) {
    return onboardingTtvCost(v);
  },
};

export default onboardingTtvCostTool;
