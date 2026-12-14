// x402-annual-discount-fit: before a SaaS founder slaps "save 20% - go annual"
// on the checkout, price the trade. The discount cannibalizes MRR from every
// taker; the 12-month lock saves the churn those takers would have had on
// monthly billing. One call answers whether the offered discount pays for
// itself: discount_works / tighten_discount / skip_annual. Pure math, no
// network. $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function annualDiscountVerdict(net_annual, breakeven_pct, offered_pct) {
  if (net_annual > 0) return "discount_works";
  if (breakeven_pct > offered_pct - 5) return "tighten_discount";
  return "skip_annual";
}

export function annualDiscountFit({ monthly_price_usd, active_subscribers, target_annual_take_rate_pct, churn_monthly_pct, discount_offered_pct, payment_fee_pct } = {}) {
  const monthly = Number(monthly_price_usd);
  const subs = Number(active_subscribers);
  const takeRate = (Number(target_annual_take_rate_pct) === 0 ? 0 : Number(target_annual_take_rate_pct) || 25) / 100;
  const churn = (Number(churn_monthly_pct) === 0 ? 0 : Number(churn_monthly_pct) || 3) / 100;
  const discount = (Number(discount_offered_pct) === 0 ? 0 : Number(discount_offered_pct) || 20) / 100;
  const fee = (Number(payment_fee_pct) === 0 ? 0 : Number(payment_fee_pct) || 2.9) / 100;

  const takers = subs * takeRate;
  // churn the lock prevents: share of a year's takers that monthly billing
  // would have lost within 12 months, i.e. 1 - (1 - churn)^12
  const churnSavedFrac = 1 - Math.pow(1 - churn, 12);

  const annual_revenue_per_sub = r2(monthly * 12 * (1 - discount));
  const expected_uplift_subs = r4(takers * churnSavedFrac);
  const takers_annual = r2(takers * annual_revenue_per_sub);
  const churn_saved_value = r2(expected_uplift_subs * annual_revenue_per_sub);
  const mrr_cannibalized = r2(takers * monthly * discount);
  const full_price_annual = r2(takers * monthly * 12);
  // payment fees scale both the annual take and the monthly baseline, so the
  // net keeps the same fractional haircut
  const net_annual = r2((takers_annual + churn_saved_value - full_price_annual) * (1 - fee));
  // max discount where the annual take still beats the full-price baseline:
  // (1 - d) * (1 + churnSavedFrac) = 1  =>  d = churnSavedFrac / (1 + churnSavedFrac)
  const breakeven_discount_pct = r2(100 * (churnSavedFrac / (1 + churnSavedFrac)));

  const verdict = takers <= 0 ? "skip_annual" : annualDiscountVerdict(net_annual, breakeven_discount_pct, discount * 100);

  const copy = {
    discount_works: {
      money_note: "annual discount fit: the churn the 12-month lock prevents is worth more than the MRR the discount gives up - the offer sits under the breakeven discount, so the plan adds cash instead of burning it",
      headline: `discount_works: ${r2(discount * 100)}% annual discount on ${r4(takers)} taker subs nets ${net_annual.toFixed(2)} USD this year (churn saved ${churn_saved_value.toFixed(2)} USD, MRR cannibalized ${mrr_cannibalized.toFixed(2)} USD/mo, breakeven ${breakeven_discount_pct.toFixed(2)}%)`,
      action: "ship the annual plan at the offered discount; re-run if churn or the target take rate shifts enough to close the breakeven gap",
    },
    tighten_discount: {
      money_note: "annual discount fit: at this level the discount gives up more MRR than lock-in saves, but breakeven sits within five points of the offer - a few points off the discount flips the plan positive",
      headline: `tighten_discount: ${r2(discount * 100)}% annual discount on ${r4(takers)} taker subs nets ${net_annual.toFixed(2)} USD this year - breakeven is ${breakeven_discount_pct.toFixed(2)}%, tighten the offer toward it`,
      action: "cut the discount toward the breakeven figure or raise the target take rate, then re-run before putting the annual toggle live",
    },
    skip_annual: {
      money_note: "annual discount fit: the discount outweighs everything the lock-in saves by a wide margin - shipping this annual plan burns MRR, monthly billing is the better contract at these numbers",
      headline: `skip_annual: ${r2(discount * 100)}% annual discount on ${r4(takers)} taker subs nets ${net_annual.toFixed(2)} USD this year against a ${breakeven_discount_pct.toFixed(2)}% breakeven - the discount is too far past it`,
      action: "keep monthly-only billing; re-run only if churn rises or the offered discount drops far enough to clear the breakeven gap",
    },
  };

  return {
    annual_revenue_per_sub,
    expected_uplift_subs,
    churn_saved_value,
    mrr_cannibalized,
    net_annual,
    breakeven_discount_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const annualDiscountFitTool = {
  slug: "x402-annual-discount-fit",
  path: "/api/x402/x402-annual-discount-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Annual Discount Fit",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-annual-discount-fit fits an annual-plan discount without burning MRR: weighs discount cannibalization on takers against churn the 12-month lock saves. Returns annual_revenue_per_sub, churn_saved_value, mrr_cannibalized, net_annual, breakeven_discount_pct, discount_works / tighten_discount / skip_annual. $0.002 on Base. Params: monthly_price_usd=, active_subscribers= (required), target_annual_take_rate_pct=, churn_monthly_pct=, discount_offered_pct=, payment_fee_pct=.",
  params: {
    monthly_price_usd: { description: "current monthly plan price in USD, required, > 0" },
    active_subscribers: { description: "active monthly subscribers, required, integer >= 1" },
    target_annual_take_rate_pct: { description: "share of subs expected to take the annual plan, default 25" },
    churn_monthly_pct: { description: "monthly churn percentage, default 3" },
    discount_offered_pct: { description: "annual discount offered vs monthly, default 20" },
    payment_fee_pct: { description: "payment processing fee percentage, default 2.9" },
  },
  required: ["monthly_price_usd", "active_subscribers"],
  exampleQuery: {
    monthly_price_usd: "49",
    active_subscribers: "800",
    target_annual_take_rate_pct: "25",
    churn_monthly_pct: "3",
    discount_offered_pct: "20",
    payment_fee_pct: "2.9",
  },
  outputSchema: {
    type: "object",
    properties: {
      annual_revenue_per_sub: { type: "number" },
      expected_uplift_subs: { type: "number" },
      churn_saved_value: { type: "number" },
      mrr_cannibalized: { type: "number" },
      net_annual: { type: "number" },
      breakeven_discount_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["annual_revenue_per_sub", "expected_uplift_subs", "churn_saved_value", "mrr_cannibalized", "net_annual", "breakeven_discount_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "annual_revenue_per_sub": 470.4,
      "expected_uplift_subs": 61.2315,
      "churn_saved_value": 28803.3,
      "mrr_cannibalized": 1960,
      "net_annual": 5130.08,
      "breakeven_discount_pct": 23.44,
      "verdict": "discount_works",
      "money_note": "annual discount fit: the churn the 12-month lock prevents is worth more than the MRR the discount gives up - the offer sits under the breakeven discount, so the plan adds cash instead of burning it",
      "headline": "discount_works: 20% annual discount on 200 taker subs nets 5130.08 USD this year (churn saved 28803.30 USD, MRR cannibalized 1960.00 USD/mo, breakeven 23.44%)",
      "action": "ship the annual plan at the offered discount; re-run if churn or the target take rate shifts enough to close the breakeven gap"
    },
  validate(q) {
    if (q?.monthly_price_usd === undefined || String(q.monthly_price_usd).trim() === "") return { ok: false, error: "MONTHLY_PRICE_USD_REQUIRED" };
    const monthly = Number(q.monthly_price_usd);
    if (!Number.isFinite(monthly) || monthly <= 0) return { ok: false, error: "MONTHLY_PRICE_USD_INVALID (POSITIVE NUMBER)" };
    if (q?.active_subscribers === undefined || String(q.active_subscribers).trim() === "") return { ok: false, error: "ACTIVE_SUBSCRIBERS_REQUIRED" };
    const subs = Number(q.active_subscribers);
    if (!Number.isInteger(subs) || subs < 1) return { ok: false, error: "ACTIVE_SUBSCRIBERS_INVALID (INTEGER >= 1)" };
    const takeRaw = q.target_annual_take_rate_pct;
    if (takeRaw !== undefined && String(takeRaw).trim() !== "") {
      const take = Number(takeRaw);
      if (!Number.isFinite(take) || take < 0 || take > 100) return { ok: false, error: "TARGET_ANNUAL_TAKE_RATE_PCT_INVALID (NUMBER 0-100)" };
    }
    const churnRaw = q.churn_monthly_pct;
    if (churnRaw !== undefined && String(churnRaw).trim() !== "") {
      const churn = Number(churnRaw);
      if (!Number.isFinite(churn) || churn < 0 || churn >= 100) return { ok: false, error: "CHURN_MONTHLY_PCT_INVALID (NUMBER 0-100)" };
    }
    const discountRaw = q.discount_offered_pct;
    if (discountRaw !== undefined && String(discountRaw).trim() !== "") {
      const discount = Number(discountRaw);
      if (!Number.isFinite(discount) || discount < 0 || discount >= 100) return { ok: false, error: "DISCOUNT_OFFERED_PCT_INVALID (NUMBER 0-100)" };
    }
    const feeRaw = q.payment_fee_pct;
    if (feeRaw !== undefined && String(feeRaw).trim() !== "") {
      const fee = Number(feeRaw);
      if (!Number.isFinite(fee) || fee < 0 || fee >= 100) return { ok: false, error: "PAYMENT_FEE_PCT_INVALID (NUMBER 0-100)" };
    }
    return { ok: true, value: {
      monthly_price_usd: monthly,
      active_subscribers: subs,
      target_annual_take_rate_pct: takeRaw === undefined || String(takeRaw).trim() === "" ? 25 : Number(takeRaw),
      churn_monthly_pct: churnRaw === undefined || String(churnRaw).trim() === "" ? 3 : Number(churnRaw),
      discount_offered_pct: discountRaw === undefined || String(discountRaw).trim() === "" ? 20 : Number(discountRaw),
      payment_fee_pct: feeRaw === undefined || String(feeRaw).trim() === "" ? 2.9 : Number(feeRaw),
    } };
  },
  async run(v) {
    return annualDiscountFit(v);
  },
};

export default annualDiscountFitTool;
