// x402-price-increase-fit: before a founder ships a price increase, net it out
// like Price Intelligently would - post-raise MRR is eroded by the churn uplift
// the increase itself causes, the share of remaining customers who downgrade
// back to the old price, and the elasticity drag on new signup volume, then the
// net monthly delta is judged against how fast it pays back the churn+downgrade
// revenue hole. A grandfathering window (existing customers keep the old price,
// only new signups pay the new one) is modeled as the safer path. One call
// answers "raise now, raise by segment, or hold": raise_now / segment_raise /
// hold_price. Pure math, no network. $0.002 USDC on Base. Preview at the
// -preview URL.
// Model notes (documented assumptions):
// - monthly new-signup inflow is modeled as pre_mrr / 12 (a year to rebuild the
//   base at current pricing); only its DELTA enters the math, baseline churn is
//   equal before and after the raise and cancels out.
// - signup volume drop = increase_pct * elasticity, while each signup pays the
//   higher price: signup_delta = inflow * ((1+i)(1 - i*e) - 1); drag = -delta.
// - payback_months = churn+downgrade loss / net monthly delta (999 sentinel
//   when net <= 0, i.e. no payback).
// - grandfathering window delta = signup delta only (existing base untouched
//   during the window); requires grandfathering_months >= 1 to exist.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function priceIncreaseVerdict(net_monthly_delta, payback_months, grandfathered_monthly_delta) {
  if (net_monthly_delta > 0 && payback_months < 3) return "raise_now";
  if (net_monthly_delta > 0) return "segment_raise"; // positive net but payback >= 3 months
  if (grandfathered_monthly_delta > 0) return "segment_raise"; // only the grandfathered window is positive
  return "hold_price";
}

export function priceIncreaseFit({
  customers,
  current_price_usd,
  increase_pct,
  churn_uplift_pct,
  downgrade_pct,
  new_signup_elasticity_pct,
  grandfathering_months,
} = {}) {
  const cust = Number(customers);
  const price = Number(current_price_usd);
  const inc = Number(increase_pct);
  const churnUp = Number(churn_uplift_pct);
  const downg = Number(downgrade_pct);
  const elasticity = Number(new_signup_elasticity_pct);
  const gMonths = Number(grandfathering_months);

  const pre_mrr = r2(cust * price);
  const new_price_usd = r2(price * (1 + inc / 100));
  const price_delta = r2(new_price_usd - price);
  const churned_customers = r2(cust * (churnUp / 100));
  const retained_customers = r2(cust - churned_customers);
  const downgraded_customers = r2(retained_customers * (downg / 100));
  const full_payers = r2(retained_customers - downgraded_customers);
  const post_mrr = r2(full_payers * new_price_usd + downgraded_customers * price);
  const gain_from_raise = r2(full_payers * price_delta);
  const churn_downgrade_loss = r2(churned_customers * price + downgraded_customers * price_delta);

  const signup_inflow_mrr = pre_mrr / 12;
  const volume_drop = (inc / 100) * (elasticity / 100);
  const signup_delta_raw = signup_inflow_mrr * ((1 + inc / 100) * (1 - volume_drop) - 1);
  const new_signup_drag = r2(-signup_delta_raw);

  const grandfathered_monthly_delta = gMonths >= 1 ? r2(signup_delta_raw) : 0;
  const net_monthly_delta = r2(gain_from_raise - churn_downgrade_loss - new_signup_drag);
  const payback_months = net_monthly_delta > 0 ? r2(churn_downgrade_loss / net_monthly_delta) : 999;

  const verdict = priceIncreaseVerdict(net_monthly_delta, payback_months, grandfathered_monthly_delta);

  const copy = {
    raise_now: {
      money_note:
        "price increase fit: after the churn uplift, downgrade share and signup elasticity the net monthly delta stays positive and pays back the churn+downgrade revenue in under three months - the raise out-earns its own damage, ship it",
      headline: `raise_now: ${cust} customers at ${price.toFixed(2)} USD/mo raised ${inc}% to ${new_price_usd.toFixed(2)} - post MRR ${post_mrr.toFixed(2)} vs pre ${pre_mrr.toFixed(2)}, net +${net_monthly_delta.toFixed(2)} USD/month after ${churn_downgrade_loss.toFixed(2)} churn+downgrade loss and ${new_signup_drag.toFixed(2)} signup drag, payback ${payback_months.toFixed(2)} months`,
      action:
        "ship the increase to all customers; re-run with the real churn uplift from a beta cohort before committing, since churn_uplift_pct is the assumption this verdict is most sensitive to",
    },
    segment_raise: {
      money_note:
        net_monthly_delta > 0
          ? "price increase fit: the net monthly delta is positive but payback runs three months or longer - the raise works on paper yet the churn you buy is expensive, stage it by segment instead of a blanket increase"
          : "price increase fit: the blanket raise nets out negative, but grandfathering existing customers at the old price keeps the window positive - raise new signups to the new price now and revisit the base when the grandfathering window closes",
      headline:
        net_monthly_delta > 0
          ? `segment_raise: ${cust} customers at ${price.toFixed(2)} USD/mo raised ${inc}% to ${new_price_usd.toFixed(2)} - net +${net_monthly_delta.toFixed(2)} USD/month but payback ${payback_months.toFixed(2)} months is at or over the 3-month bar, stage by segment`
          : `segment_raise: ${cust} customers at ${price.toFixed(2)} USD/mo raised ${inc}% to ${new_price_usd.toFixed(2)} - blanket net ${net_monthly_delta.toFixed(2)} USD/month but grandfathering keeps ${grandfathered_monthly_delta.toFixed(2)} USD/month during the ${gMonths}-month window`,
      action:
        net_monthly_delta > 0
          ? "stage the increase: pick the stickiest segment first, measure real churn uplift for one billing cycle, then widen only if payback drops under three months"
          : "raise price for new signups only and grandfather existing customers for the window; before it closes, re-run with observed churn to decide whether the base follows at the new price",
    },
    hold_price: {
      money_note:
        "price increase fit: after churn uplift, downgrades and signup drag the net monthly delta is zero or negative and grandfathering does not rescue the window - the increase buys more churn than revenue, hold the current price",
      headline: `hold_price: ${cust} customers at ${price.toFixed(2)} USD/mo raised ${inc}% to ${new_price_usd.toFixed(2)} - net ${net_monthly_delta.toFixed(2)} USD/month after ${churn_downgrade_loss.toFixed(2)} churn+downgrade loss and ${new_signup_drag.toFixed(2)} signup drag, no payback inside the window`,
      action:
        "hold current pricing; work on value-adds that lift willingness to pay, and re-run when the churn_uplift_pct, downgrade_pct or elasticity assumptions improve",
    },
  };
  const chosen = copy[verdict];

  return {
    pre_mrr,
    post_mrr,
    new_price_usd,
    churned_customers,
    retained_customers,
    downgraded_customers,
    gain_from_raise,
    churn_downgrade_loss,
    new_signup_drag,
    net_monthly_delta,
    grandfathered_monthly_delta,
    payback_months,
    verdict,
    money_note: chosen.money_note,
    headline: chosen.headline,
    action: chosen.action,
  };
}

// --- tool object ---

export const priceIncreaseFitTool = {
  slug: "x402-price-increase-fit",
  path: "/api/x402/x402-price-increase-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Price Increase Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-price-increase-fit stress-tests a price increase before shipping: pre vs post MRR after churn uplift, downgrade share and signup elasticity drag, net monthly delta, payback in months, grandfathering window as the safer path. Verdict raise_now / segment_raise / hold_price. Pure math, no network. $0.002 on Base. Params: customers= (required), current_price_usd= (required), increase_pct= (required), churn_uplift_pct=, downgrade_pct=, new_signup_elasticity_pct=, grandfathering_months=.",
  params: {
    customers: { description: "active paying customers, required, integer >= 1" },
    current_price_usd: { description: "current monthly price per customer in USD, required, > 0" },
    increase_pct: { description: "planned price increase in %, required, 0..1000" },
    churn_uplift_pct: { description: "extra churn the increase itself triggers in % of customers, default 2" },
    downgrade_pct: { description: "share of retained customers who downgrade back to the old price in %, default 3" },
    new_signup_elasticity_pct: { description: "new-signup volume drop per 1% of increase (elasticity) in %, default 5" },
    grandfathering_months: { description: "months existing customers keep the old price, integer >= 0, default 3" },
  },
  required: ["customers", "current_price_usd", "increase_pct"],
  exampleQuery: {
    customers: "500",
    current_price_usd: "29",
    increase_pct: "20",
    churn_uplift_pct: "4",
    downgrade_pct: "6",
    new_signup_elasticity_pct: "8",
    grandfathering_months: "3",
  },
  outputSchema: {
    type: "object",
    properties: {
      pre_mrr: { type: "number" },
      post_mrr: { type: "number" },
      new_price_usd: { type: "number" },
      churned_customers: { type: "number" },
      retained_customers: { type: "number" },
      downgraded_customers: { type: "number" },
      gain_from_raise: { type: "number" },
      churn_downgrade_loss: { type: "number" },
      new_signup_drag: { type: "number" },
      net_monthly_delta: { type: "number" },
      grandfathered_monthly_delta: { type: "number" },
      payback_months: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["pre_mrr", "post_mrr", "new_price_usd", "churned_customers", "retained_customers", "downgraded_customers", "gain_from_raise", "churn_downgrade_loss", "new_signup_drag", "net_monthly_delta", "grandfathered_monthly_delta", "payback_months", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "pre_mrr": 14500,
      "post_mrr": 16536.96,
      "new_price_usd": 34.8,
      "churned_customers": 20,
      "retained_customers": 480,
      "downgraded_customers": 28.8,
      "gain_from_raise": 2616.96,
      "churn_downgrade_loss": 747.04,
      "new_signup_drag": -218.47,
      "net_monthly_delta": 2088.39,
      "grandfathered_monthly_delta": 218.47,
      "payback_months": 0.36,
      "verdict": "raise_now",
      "money_note": "price increase fit: after the churn uplift, downgrade share and signup elasticity the net monthly delta stays positive and pays back the churn+downgrade revenue in under three months - the raise out-earns its own damage, ship it",
      "headline": "raise_now: 500 customers at 29.00 USD/mo raised 20% to 34.80 - post MRR 16536.96 vs pre 14500.00, net +2088.39 USD/month after 747.04 churn+downgrade loss and -218.47 signup drag, payback 0.36 months",
      "action": "ship the increase to all customers; re-run with the real churn uplift from a beta cohort before committing, since churn_uplift_pct is the assumption this verdict is most sensitive to"
    },
  validate(q) {
    if (q?.customers === undefined || String(q.customers).trim() === "") return { ok: false, error: "CUSTOMERS_REQUIRED" };
    const customers = Number(q.customers);
    if (!Number.isInteger(customers) || customers < 1) return { ok: false, error: "CUSTOMERS_INVALID (INTEGER >= 1)" };
    if (q?.current_price_usd === undefined || String(q.current_price_usd).trim() === "") return { ok: false, error: "CURRENT_PRICE_USD_REQUIRED" };
    const price = Number(q.current_price_usd);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "CURRENT_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.increase_pct === undefined || String(q.increase_pct).trim() === "") return { ok: false, error: "INCREASE_PCT_REQUIRED" };
    const increase = Number(q.increase_pct);
    if (!Number.isFinite(increase) || increase < 0 || increase > 1000) return { ok: false, error: "INCREASE_PCT_INVALID (NUMBER 0..1000)" };
    const churnRaw = q.churn_uplift_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < 0 || churn > 100) return { ok: false, error: "CHURN_UPLIFT_PCT_INVALID (NUMBER 0..100)" };
    }
    const downgradeRaw = q.downgrade_pct;
    if (downgradeRaw !== undefined && String(downgradeRaw).trim() !== "") {
      const downgrade = Number(downgradeRaw);
      if (!Number.isFinite(downgrade) || downgrade < 0 || downgrade > 100) return { ok: false, error: "DOWNGRADE_PCT_INVALID (NUMBER 0..100)" };
    }
    const elasticityRaw = q.new_signup_elasticity_pct;
    if (elasticityRaw !== undefined && String(elasticityRaw).trim() !== "") {
      const elasticity = Number(elasticityRaw);
      if (!Number.isFinite(elasticity) || elasticity < 0 || elasticity > 100) return { ok: false, error: "NEW_SIGNUP_ELASTICITY_PCT_INVALID (NUMBER 0..100)" };
    }
    const gMonthsRaw = q.grandfathering_months;
    if (gMonthsRaw !== undefined && String(gMonthsRaw).trim() !== "") {
      const gMonths = Number(gMonthsRaw);
      if (!Number.isInteger(gMonths) || gMonths < 0) return { ok: false, error: "GRANDFATHERING_MONTHS_INVALID (INTEGER >= 0)" };
    }
    return { ok: true, value: {
      customers,
      current_price_usd: price,
      increase_pct: increase,
      churn_uplift_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? 2 : Number(churnRaw),
      downgrade_pct: downgradeRaw === undefined || String(downgradeRaw).trim() === "" ? 3 : Number(downgradeRaw),
      new_signup_elasticity_pct: elasticityRaw === undefined || String(elasticityRaw).trim() === "" ? 5 : Number(elasticityRaw),
      grandfathering_months: gMonthsRaw === undefined || String(gMonthsRaw).trim() === "" ? 3 : Number(gMonthsRaw),
    } };
  },
  async run(v) {
    return priceIncreaseFit(v);
  },
};

export default priceIncreaseFitTool;
