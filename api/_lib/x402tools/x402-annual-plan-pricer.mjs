// x402-annual-plan-pricer: should your annual plan exist, and at what
// discount? Compare what one annual customer pays versus what an
// average monthly payer actually delivers in 12 months given your
// churn. Answers with the maximum discount that still beats monthly
// billing, whether yours is safe, and the verdict. Offline arithmetic.
// Send price_usd_monthly=, discount_pct=, churn_pct_monthly=. $0.002
// USDC on Base. Preview at /api/x402/x402-annual-plan-pricer-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const annualPlanPricerTool = {
  slug: "x402-annual-plan-pricer",
  path: "/api/x402/x402-annual-plan-pricer",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Annual Plan Pricer",
  tags: ["pricing", "growth", "saas"],
  description:
    "Should your annual plan exist, and at what discount? One annual customer versus what an average monthly payer really delivers in 12 months given churn: max safe discount, whether yours is safe, and a verdict with the number to quote. Offline arithmetic. Send price_usd_monthly=, discount_pct=, churn_pct_monthly=. $0.002 USDC on Base. Preview at /api/x402/x402-annual-plan-pricer-preview.",
  params: {
    price_usd_monthly: { description: "monthly plan price, USD" },
    discount_pct: { description: "discount the annual plan gives off 12x monthly, percent" },
    churn_pct_monthly: { description: "share of monthly customers leaving each month, percent" },
  },
  required: ["price_usd_monthly", "discount_pct", "churn_pct_monthly"],
  exampleQuery: { price_usd_monthly: "29", discount_pct: "17", churn_pct_monthly: "25" },
  outputSchema: { type: "object", properties: { max_safe_discount_pct: { type: "number" }, "expected_months_monthly": { "type": "number" }, "monthly_payer_12m_revenue_usd": { "type": "number" }, "annual_price_usd": { "type": "number" }, "annual_minus_monthly_usd": { "type": "number" }, "avg_lifetime_months": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "expected_months_monthly": 4,
      "monthly_payer_12m_revenue_usd": 116,
      "annual_price_usd": 288.84,
      "annual_minus_monthly_usd": 172.84,
      "max_safe_discount_pct": 66.67,
      "avg_lifetime_months": 4,
      "money_note": "$288.84 annual vs $116 from an average monthly payer over 12 months (stays 4 months at 25% churn); max safe discount 66.67%",
      "action": "annual pays: an average monthly payer only lasts 4 months before churning, so $288.84 upfront beats $116 collected, by $172.84 per customer; push the annual plan hard at 17% off, max safe is 66.67%"
    },
  validate(q) {
    for (const k of ["price_usd_monthly", "discount_pct", "churn_pct_monthly"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const price = Number(q.price_usd_monthly);
    const disc = Number(q.discount_pct);
    const churn = Number(q.churn_pct_monthly);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usd_monthly_invalid" };
    if (!Number.isFinite(disc) || disc < 0 || disc >= 100) return { ok: false, error: "discount_pct_must_be_0_to_99" };
    if (!Number.isFinite(churn) || churn < 0 || churn <= 0 || churn > 100) return { ok: false, error: "churn_pct_monthly_must_be_above_0_up_to_100" };
    return { ok: true, value: { price, disc, churn } };
  },
  async run(v) {
    const price = Number(v.price ?? v.price_usd_monthly);
    const disc = Number(v.disc ?? v.discount_pct);
    const churn = Number(v.churn ?? v.churn_pct_monthly);
    const expectedMonths = Math.min(12, r2(100 / churn));
    const monthlyRevenue = r2(price * expectedMonths);
    const annualPrice = r2(price * 12 * (1 - disc / 100));
    const maxSafe = Math.max(0, r2((1 - monthlyRevenue / (price * 12)) * 100));
    const delta = r2(annualPrice - monthlyRevenue);
    const safe = disc <= maxSafe;
    const floor = 100 / churn;
    const capped = floor >= 12;
    let action;
    if (capped) {
      action = safe
        ? `low churn means most monthly payers already stay 12 months, so a discount only gives money away; cap the annual discount at ${maxSafe}% or lower, and sell the annual plan as a convenience, not a deal`
        : `your ${disc}% discount burns cash: with churn this low the average monthly payer stays the full year, so the max safe discount is ${maxSafe}%; offer a smaller one (${Math.max(0, Math.min(10, Math.round(maxSafe)))}%) or skip the annual plan`;
    } else if (safe) {
      action = `annual pays: an average monthly payer only lasts ${expectedMonths} months before churning, so $${annualPrice} upfront beats $${monthlyRevenue} collected, by $${delta} per customer; push the annual plan hard at ${disc}% off, max safe is ${maxSafe}%`;
    } else {
      action = `the discount eats the lock-in: even with churn at ${churn}%/month, your ${disc}% off gives up more than churn costs; the max safe discount is ${maxSafe}%`;
    }
    return { ok: true, result: {
      expected_months_monthly: expectedMonths,
      monthly_payer_12m_revenue_usd: monthlyRevenue,
      annual_price_usd: annualPrice,
      annual_minus_monthly_usd: delta,
      max_safe_discount_pct: maxSafe,
      avg_lifetime_months: r2(floor),
      money_note: `$${annualPrice} annual vs $${monthlyRevenue} from an average monthly payer over 12 months (stays ${expectedMonths} months at ${churn}% churn); max safe discount ${maxSafe}%`,
      action,
    } };
  },
};
