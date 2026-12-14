// x402-cac-payback: how many months until a customer pays back what you
// paid to win them, and whether the lifetime value is worth the cost.
// Payback months, customer lifetime in months, LTV to CAC ratio, and a
// verdict with the fastest lever. Offline arithmetic. Send cac_usd=,
// price_usd=, gross_margin_pct=, churn_pct_monthly=. $0.002 USDC on
// Base. Preview at /api/x402/x402-cac-payback-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const cacPaybackTool = {
  slug: "x402-cac-payback",
  path: "/api/x402/x402-cac-payback",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno CAC Payback",
  tags: ["growth", "unit-economics", "saas"],
  description:
    "Payback months on customer acquisition cost, average customer lifetime, LTV to CAC ratio, and a verdict with the fastest lever to pull. Offline arithmetic. Send cac_usd=, price_usd=, gross_margin_pct=, churn_pct_monthly=. $0.002 USDC on Base. Preview at /api/x402/x402-cac-payback-preview.",
  params: {
    cac_usd: { description: "cost to acquire one customer, USD" },
    price_usd: { description: "price per month per customer, USD" },
    gross_margin_pct: { description: "gross margin on that price, percent" },
    churn_pct_monthly: { description: "share of customers leaving each month, percent" },
  },
  required: ["cac_usd", "price_usd", "gross_margin_pct", "churn_pct_monthly"],
  exampleQuery: { cac_usd: "120", price_usd: "29", gross_margin_pct: "80", churn_pct_monthly: "7" },
  outputSchema: { type: "object", properties: { payback_months: { type: "number" }, "monthly_margin_usd": { "type": "number" }, "lifetime_months": { "type": "number" }, "ltv_usd": { "type": "number" }, "ltv_to_cac": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "monthly_margin_usd": 23.2,
      "payback_months": 5.17,
      "lifetime_months": 14.29,
      "ltv_usd": 331.53,
      "ltv_to_cac": 2.76,
      "money_note": "$120 CAC vs $23.2/month margin: payback 5.17, lifetime 14.29 months, LTV $331.53, ratio 2.76",
      "action": "churn eats the value: LTV:CAC is 2.76, below the 3 floor; fix retention before spend, cutting monthly churn a point is worth more than any cheaper channel"
    },
  validate(q) {
    for (const k of ["cac_usd", "price_usd", "gross_margin_pct", "churn_pct_monthly"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const cac = Number(q.cac_usd);
    const price = Number(q.price_usd);
    const margin = Number(q.gross_margin_pct);
    const churn = Number(q.churn_pct_monthly);
    if (!Number.isFinite(cac) || cac < 0) return { ok: false, error: "cac_usd_invalid" };
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usd_invalid" };
    if (!Number.isFinite(margin) || margin <= 0 || margin > 100) return { ok: false, error: "gross_margin_pct_must_be_1_to_100" };
    if (!Number.isFinite(churn) || churn < 0 || churn > 100) return { ok: false, error: "churn_pct_monthly_must_be_0_to_100" };
    return { ok: true, value: { cac, price, margin, churn } };
  },
  async run(v) {
    const monthlyMargin = v.price * v.margin / 100;
    const payback = monthlyMargin > 0 ? r2(v.cac / monthlyMargin) : null;
    const lifetime = v.churn > 0 ? r2(100 / v.churn) : null;
    const ltv = lifetime !== null ? r2(monthlyMargin * lifetime) : null;
    const ratio = ltv !== null && v.cac > 0 ? r2(ltv / v.cac) : null;
    let action;
    const problems = [];
    if (ratio !== null && ratio < 3) problems.push(`LTV:CAC is ${ratio}, below the 3 floor`);
    if (payback !== null && payback > 6) problems.push(`payback takes ${payback} months, cash dies before it returns`);
    if (!problems.length) {
      action = `unit economics hold: payback ${payback ?? 0} months, LTV:CAC ${ratio ?? "infinite"}; the fastest lever is raising price or margin, not buying more customers`;
    } else if (problems.length === 2) {
      action = `both floors are broken: ${problems[0]}, ${problems[1]}; raise price or margin first and pause paid acquisition, every new customer deepens the hole`;
    } else if (problems[0].startsWith("LTV")) {
      action = `churn eats the value: ${problems[0]}; fix retention before spend, cutting monthly churn a point is worth more than any cheaper channel`;
    } else {
      action = `cash timing is the problem: ${problems[0]}; ask for an annual plan upfront or cut the acquisition cost, a customer who pays yearly pays back on day one`;
    }
    return { ok: true, result: {
      monthly_margin_usd: r2(monthlyMargin),
      payback_months: payback,
      lifetime_months: lifetime,
      ltv_usd: ltv,
      ltv_to_cac: ratio,
      money_note: `$${r2(v.cac)} CAC vs $${r2(monthlyMargin)}/month margin: payback ${payback ?? "never at this margin"}, lifetime ${lifetime ?? "no churn, unbounded"} months, LTV $${ltv ?? "unbounded"}, ratio ${ratio ?? "infinite"}`,
      action,
    } };
  },
};
