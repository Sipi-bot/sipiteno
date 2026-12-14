// x402-burn-multiple: how many dollars you burn to create one dollar of
// new annual recurring revenue. It is the single best measure of whether
// growth spending is working: divide the cash you burned over a period
// by the net new ARR you added in the same period. Under 1 is great,
// above 3 is expensive. Offline arithmetic. Send net_cash_burn_usd=,
// net_new_arr_usd=, period_months=. $0.002 USDC on Base. Preview at
// /api/x402/x402-burn-multiple-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const burnMultipleTool = {
  slug: "x402-burn-multiple",
  path: "/api/x402/x402-burn-multiple",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Burn Multiple",
  tags: ["saas", "finance", "unit-economics"],
  description:
    "Cash efficiency of growth: burn multiple = net cash burned divided by net new ARR added in the same period, so you know how many dollars it costs to create one dollar of annual recurring revenue, plus a verdict band (under 1 great, 1 to 2 good, 2 to 3 watch it, above 3 expensive, negative ARR means churn is winning). Offline arithmetic. Send net_cash_burn_usd=, net_new_arr_usd=, period_months=. $0.002 USDC on Base. Preview at /api/x402/x402-burn-multiple-preview.",
  params: {
    net_cash_burn_usd: { description: "total cash burned over the period: expenses minus revenue, USD, positive number" },
    net_new_arr_usd: { description: "annual recurring revenue added in the same period, after churn, USD, can be negative" },
    period_months: { description: "length of the measurement period in months, usually 3 or 6" },
  },
  required: ["net_cash_burn_usd", "net_new_arr_usd", "period_months"],
  exampleQuery: { net_cash_burn_usd: "60000", net_new_arr_usd: "40000", period_months: "3" },
  outputSchema: { type: "object", properties: { burn_multiple: { type: "number" }, "band": { "type": "string" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "burn_multiple": 1.5,
      "band": "good",
      "money_note": "burn multiple $1.5: $60000 burned in 3 months for $40000 net new ARR ($240000/year burn pace)",
      "action": "good: $1.5 of cash per $1 of new ARR is normal for a healthy SaaS; growth is paying for itself within roughly 5 months of the same period length, so keep the pace and re-measure every quarter: above 2 the story changes"
    },
  validate(q) {
    for (const k of ["net_cash_burn_usd", "net_new_arr_usd", "period_months"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const burn = Number(q.net_cash_burn_usd);
    const arr = Number(q.net_new_arr_usd);
    const months = Number(q.period_months);
    if (!Number.isFinite(burn) || burn <= 0) return { ok: false, error: "net_cash_burn_usd_invalid" };
    if (!Number.isFinite(arr)) return { ok: false, error: "net_new_arr_usd_invalid" };
    if (!Number.isFinite(months) || months <= 0 || months > 36) return { ok: false, error: "period_months_invalid" };
    return { ok: true, value: { burn, arr, months } };
  },
  async run(v) {
    if (v.arr <= 0) {
      return { ok: true, result: {
        burn_multiple: null,
        band: "churn is winning",
        money_note: `burned $${r2(v.burn)} over ${v.months} months while net ARR moved $${r2(v.arr)}: the company paid cash to shrink`,
        action: `stop spending on growth until retention is fixed: you burned $${r2(v.burn)} in ${v.months} months and net new ARR is $${r2(v.arr)}, so every growth dollar buys shrinking revenue; churn cancels what sales wins, and no burn multiple exists for a business that loses more ARR than it adds; fix retention, raise prices, or find the leak before buying any more growth`,
      } };
    }
    const bm = r2(v.burn / v.arr);
    const annualizedBurn = r2(v.burn * 12 / v.months);
    let action;
    if (bm < 1) {
      action = `great efficiency: $${bm} of cash per $1 of new ARR means every dollar burned comes back as more than a dollar of recurring revenue within the year; at this burn multiple raising or spending more is cheap, so push growth while it lasts and watch that the number does not drift above 1 as you scale`;
    } else if (bm <= 2) {
      action = `good: $${bm} of cash per $1 of new ARR is normal for a healthy SaaS; growth is paying for itself within roughly ${Math.max(1, Math.ceil(v.months * bm))} months of the same period length, so keep the pace and re-measure every quarter: above 2 the story changes`;
    } else if (bm <= 3) {
      action = `watch it: $${bm} of cash per $1 of new ARR means growth is real but expensive, each recurring dollar costs three dollars of runway at the top of the band; you burned $${r2(v.burn)} in ${v.months} months ($${annualizedBurn}/year pace); cut acquisition costs, lift prices, or slow hiring before investors read this number`;
    } else {
      action = `expensive: $${bm} of cash per $1 of new ARR means each recurring dollar costs you more than three dollars of runway, and at $${annualizedBurn}/year pace this burns trust and cash together; either fix the sales machine (better close rate, higher prices, cheaper channels) or cut burn now, because nobody funds a burn multiple above 3 for long`;
    }
    return { ok: true, result: {
      burn_multiple: bm,
      band: bm < 1 ? "great" : bm <= 2 ? "good" : bm <= 3 ? "watch" : "expensive",
      money_note: `burn multiple $${bm}: $${r2(v.burn)} burned in ${v.months} months for $${r2(v.arr)} net new ARR ($${annualizedBurn}/year burn pace)`,
      action,
    } };
  },
};
