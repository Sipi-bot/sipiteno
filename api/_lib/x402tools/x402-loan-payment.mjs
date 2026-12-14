// x402-loan-payment: amortized loan payment calculator, offline.
// Fintech agents quote monthly payments constantly. Standard
// annuity formula: monthly payment P&I, total paid, total
// interest, payoff schedule length. Accepts term in months or
// years. Pure JS, no upstream. Send principal=10000&annual_rate=6.5
// &months=36 (or years=3). $0.002 USDC on Base.
// Preview at /api/x402/x402-loan-payment-preview.

export const loanTool = {
  slug: "x402-loan-payment",
  path: "/api/x402/x402-loan-payment",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Loan Payment",
  tags: ["loan", "finance", "calculator"],
  description:
    "Amortized loan payment calculator, offline: monthly P&I payment, total paid, total interest, payoff length. Standard annuity formula. Send principal, annual_rate (percent) and months (or years). $0.002 USDC on Base. Preview at /api/x402/x402-loan-payment-preview.",
  params: { principal: { description: "loan amount, positive number" }, annual_rate: { description: "annual interest rate in percent, e.g. 6.5" }, months: { description: "term in months" }, years: { description: "term in years (alternative to months)" } },
  required: ["principal", "annual_rate"],
  exampleQuery: { principal: "10000", annual_rate: "6.5", months: "36" },
  outputSchema: { type: "object", properties: { monthly_payment: { type: "number" }, total_interest: { type: "number" }, "principal": { "type": "number" }, "annual_rate_percent": { "type": "number" }, "months": { "type": "number" }, "total_paid": { "type": "number" }, "interest_share_percent": { "type": "number" } }, required: ["monthly_payment", "total_interest"] },
  outputExample: {
      "principal": 10000,
      "annual_rate_percent": 6.5,
      "months": 36,
      "monthly_payment": 306.49,
      "total_paid": 11033.64,
      "total_interest": 1033.64,
      "interest_share_percent": 10.34
    },
  validate(q) {
    const principal = Number(q?.principal);
    const annualRate = Number(q?.annual_rate);
    if (!Number.isFinite(principal) || principal <= 0) return { ok: false, error: "principal_required_positive_number" };
    if (!Number.isFinite(annualRate) || annualRate < 0) return { ok: false, error: "annual_rate_required_non_negative_percent" };
    let months = Number(q?.months);
    if (!Number.isFinite(months) || months <= 0) months = Number(q?.years) * 12;
    if (!Number.isFinite(months) || months <= 0 || months > 1200) return { ok: false, error: "term_required_months_or_years_max_100_years" };
    return { ok: true, value: { principal, annualRate, months: Math.round(months) } };
  },
  async run(v) {
    const i = v.annualRate / 100 / 12;
    const n = v.months;
    let payment;
    if (i === 0) payment = v.principal / n;
    else payment = v.principal * i / (1 - Math.pow(1 + i, -n));
    const totalPaid = payment * n;
    return { ok: true, result: {
      principal: r2(v.principal),
      annual_rate_percent: v.annualRate,
      months: n,
      monthly_payment: r2(payment),
      total_paid: r2(totalPaid),
      total_interest: r2(totalPaid - v.principal),
      interest_share_percent: Math.round((totalPaid / v.principal - 1) * 10000) / 100,
    } };
  },
};
const r2 = x => Math.round(x * 100) / 100;
