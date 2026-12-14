// x402-review-incentive-fit: before an agent budgeting retention spend pays
// customers for reviews (the Yotpo/Okendo lane), price it like the media math
// it is - organic review count from orders, extra reviews bought by the payout
// lift, the per-review conversion lift applied to monthly visitors, revenue
// from those extra orders minus the incentive spend, then net monthly gain and
// ROI per dollar. One call answers "pay for reviews, nudge for free, or skip":
// pay_for_reviews / cheaper_nudges / skip_incentives. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function reviewVerdict(paid_reviews, net_monthly_gain, roi_multiple) {
  if (paid_reviews <= 0 || net_monthly_gain <= 0) return "skip_incentives";
  if (roi_multiple >= 3) return "pay_for_reviews";
  return "cheaper_nudges";
}

export function reviewIncentiveFit({ orders_per_month, review_rate_pct_pct_optional_use_pct, incentive_cost_usd, review_lift_pct, conversion_lift_per_review_pct, monthly_visitors, avg_order_value_usd } = {}) {
  const orders = Number(orders_per_month);
  const rateNum = Number(review_rate_pct_pct_optional_use_pct);
  const rate = Number.isFinite(rateNum) ? rateNum : 10;
  const cost = Number(incentive_cost_usd);
  const liftNum = Number(review_lift_pct);
  const lift = Number.isFinite(liftNum) ? liftNum : 30;
  const perReviewNum = Number(conversion_lift_per_review_pct);
  const perReview = Number.isFinite(perReviewNum) ? perReviewNum : 0.02;
  const visitors = Number(monthly_visitors);
  const aov = Number(avg_order_value_usd);

  const organic_reviews = r4((orders * rate) / 100);
  const extra_reviews = r4((organic_reviews * lift) / 100);
  const incentive_cost = r2(extra_reviews * cost);
  const conversion_lift_total_pct = perReview * extra_reviews;
  const extra_orders = r4((visitors * conversion_lift_total_pct) / 100);
  const revenue_gain = r2(extra_orders * aov);
  const net_monthly_gain = r2(revenue_gain - incentive_cost);
  const roi_multiple = incentive_cost > 0 ? r2(revenue_gain / incentive_cost) : 0;
  const verdict = reviewVerdict(extra_reviews, net_monthly_gain, roi_multiple);

  const copy = {
    pay_for_reviews: {
      money_note: "review incentive fit: every dollar of review payout pulls back over 3x in conversion-lift revenue - the cash is buying reviews that measurably move checkout, so the spend nets out positive",
      headline: `pay_for_reviews: ${orders.toLocaleString("en-US")} orders/mo at ${rate}% baseline review rate - paying ${cost.toFixed(2)} USD/review buys ${extra_reviews} extra reviews for ${incentive_cost.toFixed(2)} USD/month, lifting visitor conversion ${conversion_lift_total_pct.toFixed(4)}pp into ${extra_orders} extra orders worth ${revenue_gain.toFixed(2)} USD - net ${net_monthly_gain.toFixed(2)} USD/month (roi ${roi_multiple}x)`,
      action: "fund the incentive at this per-review rate and cap the monthly budget at the payout spend; re-run after 90 days with the measured lift, since paid-review lifts usually decay once the novelty wears off",
    },
    cheaper_nudges: {
      money_note: "review incentive fit: the paid lift is net positive but pays back under 3x - the margin is too thin to justify cash when post-purchase email nudges and timed prompts move review rates for free",
      headline: `cheaper_nudges: ${orders.toLocaleString("en-US")} orders/mo at ${rate}% baseline review rate - paying ${cost.toFixed(2)} USD/review buys ${extra_reviews} extra reviews for ${incentive_cost.toFixed(2)} USD/month, lifting visitor conversion ${conversion_lift_total_pct.toFixed(4)}pp into ${extra_orders} extra orders worth ${revenue_gain.toFixed(2)} USD - net ${net_monthly_gain.toFixed(2)} USD/month (roi ${roi_multiple}x, under 3x)`,
      action: "run the free nudges first - post-purchase email at day 7, prompt after confirmed delivery - and only pay for reviews if the nudged baseline still leaves the review volume you need",
    },
    skip_incentives: {
      money_note: extra_reviews <= 0
        ? "review incentive fit: at this lift the payout produces zero extra reviews, so there is nothing to buy - fix the lift assumption or the baseline before spending a dollar"
        : "review incentive fit: conversion-lift revenue does not cover the per-review payout, so every paid review loses money - the incentive costs more than the orders it creates",
      headline: extra_reviews <= 0
        ? `skip_incentives: ${orders.toLocaleString("en-US")} orders/mo at ${rate}% baseline review rate with ${lift}% paid lift buys 0 extra reviews at ${cost.toFixed(2)} USD/review - net 0.00 USD/month, nothing to pay for`
        : `skip_incentives: ${orders.toLocaleString("en-US")} orders/mo at ${rate}% baseline review rate - paying ${cost.toFixed(2)} USD/review buys ${extra_reviews} extra reviews for ${incentive_cost.toFixed(2)} USD/month but only ${extra_orders} extra orders worth ${revenue_gain.toFixed(2)} USD - net ${net_monthly_gain.toFixed(2)} USD/month (roi ${roi_multiple}x)`,
      action: "skip cash incentives; invest in collection UX and timing instead, and re-run only if the per-review payout drops or the measured conversion lift per review comes in higher",
    },
  };

  const chosen = copy[verdict];

  return {
    organic_reviews,
    extra_reviews,
    incentive_cost,
    conversion_lift_total_pct,
    extra_orders,
    revenue_gain,
    net_monthly_gain,
    roi_multiple,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const reviewIncentiveFitTool = {
  slug: "x402-review-incentive-fit",
  path: "/api/x402/x402-review-incentive-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Review Incentive Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-review-incentive-fit prices paying customers for reviews: per-review payout cost, extra reviews bought from the lift, conversion lift on monthly visitors, revenue gain and net monthly gain. Verdict pay_for_reviews / cheaper_nudges / skip_incentives. Pure math, no network. $0.002 on Base. Params: orders_per_month=, incentive_cost_usd=, monthly_visitors=, avg_order_value_usd=, review_rate_pct_pct_optional_use_pct=, review_lift_pct=, conversion_lift_per_review_pct=.",
  params: {
    orders_per_month: { description: "completed orders per month, required, integer >= 1" },
    review_rate_pct_pct_optional_use_pct: { description: "share of orders that already leave a review, in %, optional, default 10 (use pct, 0..100)" },
    incentive_cost_usd: { description: "cash paid per extra review in USD, required, > 0" },
    review_lift_pct: { description: "relative lift in review rate from the incentive, in %, optional, default 30 (0..100)" },
    conversion_lift_per_review_pct: { description: "visitor-conversion lift per extra review, in percentage points, optional, default 0.02 (0..100)" },
    monthly_visitors: { description: "monthly site visitors the conversion lift applies to, required, integer >= 1" },
    avg_order_value_usd: { description: "average order value in USD, required, > 0" },
  },
  required: ["orders_per_month", "incentive_cost_usd", "monthly_visitors", "avg_order_value_usd"],
  exampleQuery: {
    orders_per_month: "400",
    review_rate_pct_pct_optional_use_pct: "10",
    incentive_cost_usd: "5",
    review_lift_pct: "30",
    conversion_lift_per_review_pct: "0.02",
    monthly_visitors: "8000",
    avg_order_value_usd: "60",
  },
  outputSchema: {
    type: "object",
    properties: {
      organic_reviews: { type: "number" },
      extra_reviews: { type: "number" },
      incentive_cost: { type: "number" },
      conversion_lift_total_pct: { type: "number" },
      extra_orders: { type: "number" },
      revenue_gain: { type: "number" },
      net_monthly_gain: { type: "number" },
      roi_multiple: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["organic_reviews", "extra_reviews", "incentive_cost", "conversion_lift_total_pct", "extra_orders", "revenue_gain", "net_monthly_gain", "roi_multiple", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "organic_reviews": 40,
      "extra_reviews": 12,
      "incentive_cost": 60,
      "conversion_lift_total_pct": 0.24,
      "extra_orders": 19.2,
      "revenue_gain": 1152,
      "net_monthly_gain": 1092,
      "roi_multiple": 19.2,
      "verdict": "pay_for_reviews",
      "money_note": "review incentive fit: every dollar of review payout pulls back over 3x in conversion-lift revenue - the cash is buying reviews that measurably move checkout, so the spend nets out positive",
      "headline": "pay_for_reviews: 400 orders/mo at 10% baseline review rate - paying 5.00 USD/review buys 12 extra reviews for 60.00 USD/month, lifting visitor conversion 0.2400pp into 19.2 extra orders worth 1152.00 USD - net 1092.00 USD/month (roi 19.2x)",
      "action": "fund the incentive at this per-review rate and cap the monthly budget at the payout spend; re-run after 90 days with the measured lift, since paid-review lifts usually decay once the novelty wears off"
    },
  validate(q) {
    if (q?.orders_per_month === undefined || String(q.orders_per_month).trim() === "") return { ok: false, error: "ORDERS_PER_MONTH_REQUIRED" };
    const orders = Number(q.orders_per_month);
    if (!Number.isInteger(orders) || orders < 1) return { ok: false, error: "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.incentive_cost_usd === undefined || String(q.incentive_cost_usd).trim() === "") return { ok: false, error: "INCENTIVE_COST_USD_REQUIRED" };
    const cost = Number(q.incentive_cost_usd);
    if (!Number.isFinite(cost) || cost <= 0) return { ok: false, error: "INCENTIVE_COST_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.monthly_visitors === undefined || String(q.monthly_visitors).trim() === "") return { ok: false, error: "MONTHLY_VISITORS_REQUIRED" };
    const visitors = Number(q.monthly_visitors);
    if (!Number.isInteger(visitors) || visitors < 1) return { ok: false, error: "MONTHLY_VISITORS_INVALID (INTEGER >= 1)" };
    if (q?.avg_order_value_usd === undefined || String(q.avg_order_value_usd).trim() === "") return { ok: false, error: "AVG_ORDER_VALUE_USD_REQUIRED" };
    const aov = Number(q.avg_order_value_usd);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)" };
    const rateRaw = q.review_rate_pct_pct_optional_use_pct;
    if (rateRaw !== undefined && String(rateRaw).trim() !== "") {
      const rate = Number(rateRaw);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "REVIEW_RATE_PCT_PCT_OPTIONAL_USE_PCT_INVALID (NUMBER 0..100)" };
    }
    const liftRaw = q.review_lift_pct;
    if (liftRaw !== undefined && String(liftRaw).trim() !== "") {
      const lift = Number(liftRaw);
      if (!Number.isFinite(lift) || lift < 0 || lift > 100) return { ok: false, error: "REVIEW_LIFT_PCT_INVALID (NUMBER 0..100)" };
    }
    const perReviewRaw = q.conversion_lift_per_review_pct;
    if (perReviewRaw !== undefined && String(perReviewRaw).trim() !== "") {
      const perReview = Number(perReviewRaw);
      if (!Number.isFinite(perReview) || perReview < 0 || perReview > 100) return { ok: false, error: "CONVERSION_LIFT_PER_REVIEW_PCT_INVALID (NUMBER 0..100)" };
    }
    return { ok: true, value: {
      orders_per_month: orders,
      review_rate_pct_pct_optional_use_pct: rateRaw === undefined || String(rateRaw).trim() === "" ? 10 : Number(rateRaw),
      incentive_cost_usd: cost,
      review_lift_pct: liftRaw === undefined || String(liftRaw).trim() === "" ? 30 : Number(liftRaw),
      conversion_lift_per_review_pct: perReviewRaw === undefined || String(perReviewRaw).trim() === "" ? 0.02 : Number(perReviewRaw),
      monthly_visitors: visitors,
      avg_order_value_usd: aov,
    } };
  },
  async run(v) {
    return reviewIncentiveFit(v);
  },
};

export default reviewIncentiveFitTool;
