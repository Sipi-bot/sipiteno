// x402-trial-conversion: what your free trial actually earns and
// costs. From trial signups to paid customers, first-month revenue,
// what serving the trials cost, what one conversion point is worth,
// and the break-even conversion rate the trial must hit. Offline
// arithmetic. Send trial_signups=, trial_to_paid_pct=,
// price_usd_monthly=, margin_pct=, trial_cost_usd=. $0.002 USDC on
// Base. Preview at /api/x402/x402-trial-conversion-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const trialConversionTool = {
  slug: "x402-trial-conversion",
  path: "/api/x402/x402-trial-conversion",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Trial Conversion",
  tags: ["growth", "saas", "onboarding"],
  description:
    "x402 trial conversion calculator: What your free trial actually earns and costs: trial signups to paid customers, first-month revenue, the cost of serving trials, what one conversion point is worth, and the break-even conversion rate the trial must hit. Offline arithmetic. Send trial_signups=, trial_to_paid_pct=, price_usd_monthly=, margin_pct=, trial_cost_usd=. $0.002 USDC on Base. Preview at /api/x402/x402-trial-conversion-preview.",
  params: {
    trial_signups: { description: "people who started the trial in the period" },
    trial_to_paid_pct: { description: "trials that became paying customers, percent" },
    price_usd_monthly: { description: "monthly price once converted, USD" },
    margin_pct: { description: "gross margin per paying customer, percent" },
    trial_cost_usd: { description: "average cost to serve one trial (support, compute, onboarding), USD" },
  },
  required: ["trial_signups", "trial_to_paid_pct", "price_usd_monthly", "margin_pct", "trial_cost_usd"],
  exampleQuery: { trial_signups: "200", trial_to_paid_pct: "12", price_usd_monthly: "29", margin_pct: "80", trial_cost_usd: "4" },
  outputSchema: { type: "object", properties: { value_per_conversion_point_usd: { type: "number" }, "paid_customers": { "type": "number" }, "first_month_revenue_usd": { "type": "number" }, "first_month_margin_usd": { "type": "number" }, "trial_cost_total_usd": { "type": "number" }, "net_usd": { "type": "number" }, "breakeven_conversion_pct": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "paid_customers": 24,
      "first_month_revenue_usd": 696,
      "first_month_margin_usd": 556.8,
      "trial_cost_total_usd": 800,
      "net_usd": -243.2,
      "value_per_conversion_point_usd": 46.4,
      "breakeven_conversion_pct": 17.24,
      "money_note": "24 paid from 200 trials: $556.8 margin vs $800 served, net $-243.2; each conversion point worth $46.4, break-even at 17.24%",
      "action": "the trial bleeds: 24 conversions bring $556.8 in margin against $800 to serve the trials, netting $-243.2; break-even is 17.24% conversion, so either cut trial cost (self-serve onboarding, shorter trial) or gate the trial behind intent (card up front, qualification form)"
    },
  validate(q) {
    for (const k of ["trial_signups", "trial_to_paid_pct", "price_usd_monthly", "margin_pct", "trial_cost_usd"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const signups = Number(q.trial_signups);
    const conv = Number(q.trial_to_paid_pct);
    const price = Number(q.price_usd_monthly);
    const margin = Number(q.margin_pct);
    const cost = Number(q.trial_cost_usd);
    if (!Number.isFinite(signups) || signups <= 0) return { ok: false, error: "trial_signups_invalid" };
    if (!Number.isFinite(conv) || conv < 0 || conv > 100) return { ok: false, error: "trial_to_paid_pct_must_be_0_to_100" };
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usd_monthly_invalid" };
    if (!Number.isFinite(margin) || margin <= 0 || margin > 100) return { ok: false, error: "margin_pct_must_be_1_to_100" };
    if (!Number.isFinite(cost) || cost < 0) return { ok: false, error: "trial_cost_usd_invalid" };
    return { ok: true, value: { signups, conv, price, margin, cost } };
  },
  async run(v) {
    const signups = Number(v.signups ?? v.trial_signups);
    const conv = Number(v.conv ?? v.trial_to_paid_pct);
    const price = Number(v.price ?? v.price_usd_monthly);
    const margin = Number(v.margin ?? v.margin_pct);
    const cost = Number(v.cost ?? v.trial_cost_usd);
    const paid = Math.floor(signups * conv / 100);
    const monthRev = r2(paid * price);
    const monthMargin = r2(paid * price * margin / 100);
    const trialCost = r2(signups * cost);
    const net = r2(monthMargin - trialCost);
    const perPoint = r2(signups * 0.01 * price * margin / 100);
    const be = signups > 0 ? r2(trialCost / (signups * price * margin / 100) * 100) : 100;
    let action;
    if (net <= 0) {
      action = `the trial bleeds: ${paid} conversions bring $${monthMargin} in margin against $${trialCost} to serve the trials, netting $${r2(net)}; break-even is ${be}% conversion, so either cut trial cost (self-serve onboarding, shorter trial) or gate the trial behind intent (card up front, qualification form)`;
    } else if (conv < be * 2) {
      action = `the trial survives but is fragile: it nets $${net} over the cost of trials, yet at ${conv}% you sit close to the ${be}% break-even; every conversion point from here is worth $${perPoint}, so spend your effort on the first-run experience, not more traffic`;
    } else {
      action = `the trial pays: ${paid} conversions from ${signups} trials, $${monthMargin} margin against $${trialCost} served, netting $${net}; each conversion point is worth $${perPoint}, and break-even sits at ${be}%, far below you, so scaling traffic is safe`;
    }
    return { ok: true, result: {
      paid_customers: paid,
      first_month_revenue_usd: monthRev,
      first_month_margin_usd: monthMargin,
      trial_cost_total_usd: trialCost,
      net_usd: net,
      value_per_conversion_point_usd: perPoint,
      breakeven_conversion_pct: be,
      money_note: `${paid} paid from ${signups} trials: $${monthMargin} margin vs $${trialCost} served, net $${net}; each conversion point worth $${perPoint}, break-even at ${be}%`,
      action,
    } };
  },
};
