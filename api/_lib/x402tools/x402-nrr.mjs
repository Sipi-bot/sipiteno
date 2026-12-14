// x402-nrr: does your customer base grow itself? Net revenue
// retention is churn minus upgrades in one number: above 100% means
// existing customers pay more every month even with zero new sales.
// From MRR, monthly churn, and monthly expansion it returns the NRR
// percentage, MRR after 12 months with no new customers, the revenue
// the leaky bucket loses, and a verdict on whether the base compounds
// or needs constant refilling. Offline arithmetic. Send
// customers_count=, price_usd_monthly=, monthly_churn_pct=,
// monthly_expansion_pct=. $0.002 USDC on Base. Preview at
// /api/x402/x402-nrr-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const nrrTool = {
  slug: "x402-nrr",
  path: "/api/x402/x402-nrr",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno NRR",
  tags: ["saas", "retention", "growth"],
  description: "x402 nrr calculator: Does your customer base grow itself? Net revenue retention is churn minus upgrades in one number: above 100% means existing customers pay more every month even with zero new sales. From MRR, monthly churn and monthly expansion it returns the NRR percentage, MRR after 12 months with no new customers, and a verdict on whether the base compounds or needs constant refilling. Offline arithmetic. $0.002 USDC on Base. Preview at /api/x402/x402-nrr-preview.",
  params: {
    customers_count: { description: "paying customers now" },
    price_usd_monthly: { description: "average monthly price per customer, USD" },
    monthly_churn_pct: { description: "customers lost per month, percent" },
    monthly_expansion_pct: { description: "monthly revenue added from upgrades per customer, percent" },
  },
  required: ["customers_count", "price_usd_monthly", "monthly_churn_pct", "monthly_expansion_pct"],
  exampleQuery: { customers_count: "150", price_usd_monthly: "39", monthly_churn_pct: "3", monthly_expansion_pct: "4.5" },
  outputSchema: { type: "object", properties: { nrr_pct: { type: "number" }, "mrr_usd": { "type": "number" }, "mrr_after_12_months_no_new_sales_usd": { "type": "number" }, "mrr_change_12_months_usd": { "type": "number" }, "churned_mrr_usd_monthly": { "type": "number" }, "new_customers_to_stand_still_monthly": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "mrr_usd": 5850,
      "nrr_pct": 101.5,
      "mrr_after_12_months_no_new_sales_usd": 6994.37,
      "mrr_change_12_months_usd": 1144.37,
      "churned_mrr_usd_monthly": 175.5,
      "new_customers_to_stand_still_monthly": 5,
      "money_note": "NRR 101.5%: $5850 MRR becomes $6994.37 in 12 months with zero new sales; churn costs $175.5/month, 5 new customers a month to stand still",
      "action": "mildly compounding: NRR 101.5% grows the base from $5850 to $6994.37 in a year with zero new sales; that is real, but 1.5% a month is slow, so treat upgrades as a lever to push, not a given"
    },
  validate(q) {
    for (const k of ["customers_count", "price_usd_monthly", "monthly_churn_pct", "monthly_expansion_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const count = Number(q.customers_count);
    const price = Number(q.price_usd_monthly);
    const churn = Number(q.monthly_churn_pct);
    const expansion = Number(q.monthly_expansion_pct);
    if (!Number.isFinite(count) || count <= 0) return { ok: false, error: "customers_count_invalid" };
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usd_monthly_invalid" };
    if (!Number.isFinite(churn) || churn < 0 || churn >= 100) return { ok: false, error: "monthly_churn_pct_must_be_0_to_99" };
    if (!Number.isFinite(expansion) || expansion < 0) return { ok: false, error: "monthly_expansion_pct_invalid" };
    return { ok: true, value: { count, price, churn, expansion } };
  },
  async run(v) {
    const mrr = r2(v.count * v.price);
    const nrr = r2(100 - v.churn + v.expansion);
    const netRate = (v.expansion - v.churn) / 100;
    const mrr12 = r2(mrr * Math.pow(1 + netRate, 12));
    const delta12 = r2(mrr12 - mrr);
    const churnMrr = r2(mrr * v.churn / 100);
    const newNeeded = v.churn > 0 ? Math.ceil(v.count * v.churn / 100) : 0;
    let action;
    if (nrr >= 105) {
      action = `the base compounds: NRR ${nrr}% means existing customers grow revenue ${r2(v.expansion - v.churn)}% a month without a single new sale; from $${mrr} MRR you drift to $${mrr12} in a year on its own, so new sales stack on top of a machine that already runs`;
    } else if (nrr > 100) {
      action = `mildly compounding: NRR ${nrr}% grows the base from $${mrr} to $${mrr12} in a year with zero new sales; that is real, but ${r2(v.expansion - v.churn)}% a month is slow, so treat upgrades as a lever to push, not a given`;
    } else if (nrr >= 90) {
      action = `slow leak: NRR ${nrr}% shrinks the base from $${mrr} to $${mrr12} in a year if you sell nothing; you must win ${newNeeded} new customers a month just to stand still, and every sale first pays for the leak before it grows anything`;
    } else {
      action = `the bucket leaks: NRR ${nrr}% drops the base from $${mrr} to $${mrr12} in a year, losing $${r2(mrr - mrr12)}, and ${newNeeded} new customers a month only tread water; fix why people leave before buying more traffic, because new sales pour into a leaking bucket`;
    }
    return { ok: true, result: {
      mrr_usd: mrr,
      nrr_pct: nrr,
      mrr_after_12_months_no_new_sales_usd: mrr12,
      mrr_change_12_months_usd: delta12,
      churned_mrr_usd_monthly: churnMrr,
      new_customers_to_stand_still_monthly: newNeeded,
      money_note: `NRR ${nrr}%: $${mrr} MRR becomes $${mrr12} in 12 months with zero new sales; churn costs $${churnMrr}/month, ${newNeeded} new customers a month to stand still`,
      action,
    } };
  },
};
