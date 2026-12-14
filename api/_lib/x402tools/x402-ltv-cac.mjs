// x402-ltv-cac: the one number that decides whether your business
// model works. From price, margin, monthly churn, and what you pay to
// win a customer it returns customer lifetime value, CAC payback
// months, the LTV:CAC ratio, and a verdict on whether to scale
// acquisition or fix the model first. Offline arithmetic. Send
// price_usd_monthly=, gross_margin_pct=, monthly_churn_pct=,
// cac_usd=. $0.002 USDC on Base. Preview at
// /api/x402/x402-ltv-cac-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const ltvCacTool = {
  slug: "x402-ltv-cac",
  path: "/api/x402/x402-ltv-cac",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno LTV CAC",
  tags: ["saas", "unit-economics", "growth"],
  description:
    "x402 ltv cac calculator: The one number that decides whether your business model works: customer lifetime value from price, margin and churn, CAC payback months, the LTV:CAC ratio, and a verdict on whether to scale acquisition or fix the model first. Offline arithmetic. Send price_usd_monthly=, gross_margin_pct=, monthly_churn_pct=, cac_usd=. $0.002 USDC on Base. Preview at /api/x402/x402-ltv-cac-preview.",
  params: {
    price_usd_monthly: { description: "monthly subscription price, USD" },
    gross_margin_pct: { description: "gross margin per customer, percent" },
    monthly_churn_pct: { description: "customers lost per month, percent" },
    cac_usd: { description: "cost to acquire one customer, USD" },
  },
  required: ["price_usd_monthly", "gross_margin_pct", "monthly_churn_pct", "cac_usd"],
  exampleQuery: { price_usd_monthly: "29", gross_margin_pct: "85", monthly_churn_pct: "4", cac_usd: "120" },
  outputSchema: { type: "object", properties: { ltv_usd: { type: "number" }, "customer_lifetime_months": { "type": "number" }, "monthly_margin_usd": { "type": "number" }, "cac_payback_months": { "type": "number" }, "ltv_to_cac_ratio": { "type": "number" }, "max_cac_at_3_to_1_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "ltv_usd": 616.25,
      "customer_lifetime_months": 25,
      "monthly_margin_usd": 24.65,
      "cac_payback_months": 4.87,
      "ltv_to_cac_ratio": 5.14,
      "max_cac_at_3_to_1_usd": 205.42,
      "money_note": "LTV $616.25 over 25 months vs CAC $120: ratio 5.14:1, payback 4.87 months, healthy cap $205.42 CAC at 3:1",
      "action": "the model scales: a customer is worth $616.25 against $120 to win, that is 5.14:1, and payback lands in 4.87 months; spend more on acquisition while this holds, churn is your only real enemy"
    },
  validate(q) {
    for (const k of ["price_usd_monthly", "gross_margin_pct", "monthly_churn_pct", "cac_usd"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const price = Number(q.price_usd_monthly);
    const margin = Number(q.gross_margin_pct);
    const churn = Number(q.monthly_churn_pct);
    const cac = Number(q.cac_usd);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usd_monthly_invalid" };
    if (!Number.isFinite(margin) || margin <= 0 || margin > 100) return { ok: false, error: "gross_margin_pct_must_be_1_to_100" };
    if (!Number.isFinite(churn) || churn <= 0 || churn >= 100) return { ok: false, error: "monthly_churn_pct_must_be_above_0_below_100" };
    if (!Number.isFinite(cac) || cac < 0) return { ok: false, error: "cac_usd_invalid" };
    return { ok: true, value: { price, margin, churn, cac } };
  },
  async run(v) {
    const monthlyMargin = r2(v.price * v.margin / 100);
    const lifetimeMonths = r2(100 / v.churn);
    const ltv = r2(monthlyMargin * lifetimeMonths);
    const payback = v.cac > 0 ? r2(v.cac / monthlyMargin) : 0;
    const ratio = v.cac > 0 ? r2(ltv / v.cac) : null;
    const maxCac = r2(ltv / 3);
    let action;
    if (v.cac === 0) {
      action = `no CAC entered, so the ratio cannot be computed yet: a customer is worth $${ltv} over ${lifetimeMonths} months; once you know what winning one costs, anything under $${maxCac} keeps the healthy 3:1 bar`;
    } else if (ratio >= 3 && payback <= 12) {
      action = `the model scales: a customer is worth $${ltv} against $${v.cac} to win, that is ${ratio}:1, and payback lands in ${payback} months; spend more on acquisition while this holds, churn is your only real enemy`;
    } else if (ratio >= 1.5) {
      action = `it works but weakly: ${ratio}:1 and payback in ${payback} months ${payback > 12 ? "is past a year" : "is fine"}; healthy is 3:1, which means either cutting CAC to $${maxCac}, cutting churn, or raising price before scaling spend`;
    } else if (ratio >= 1) {
      action = `you are treading water: every $${v.cac} customer returns $${ltv}, only ${ratio}:1; scaling ads now buys growth that cashes out as noise, fix churn (now ${v.churn}% monthly, lifetime ${lifetimeMonths} months) or price first`;
    } else {
      action = `the model is upside down: $${v.cac} to win a customer worth $${ltv} is ${ratio}:1, below 1; every new customer loses money, stop paid acquisition today and fix price, churn, or the sales process before any spend`;
    }
    return { ok: true, result: {
      ltv_usd: ltv,
      customer_lifetime_months: lifetimeMonths,
      monthly_margin_usd: monthlyMargin,
      cac_payback_months: payback,
      ltv_to_cac_ratio: ratio,
      max_cac_at_3_to_1_usd: maxCac,
      money_note: `LTV $${ltv} over ${lifetimeMonths} months vs CAC $${v.cac}: ratio ${ratio}:1, payback ${payback} months, healthy cap $${maxCac} CAC at 3:1`,
      action,
    } };
  },
};
