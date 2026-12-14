// x402-guarantee-economics: should you offer a money-back guarantee?
// It costs refunds and buys conversions. This tool compares profit
// with and without the guarantee per 100 visitors, shows the break-
// even refund rate, and gives a verdict with the number to hold the
// guarantee to. Offline arithmetic. Send aov_usd=, margin_pct=,
// current_conversion_pct=, conversion_lift_pct=, refund_rate_pct=.
// $0.002 USDC on Base. Preview at
// /api/x402/x402-guarantee-economics-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const guaranteeEconomicsTool = {
  slug: "x402-guarantee-economics",
  path: "/api/x402/x402-guarantee-economics",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Guarantee Economics",
  tags: ["pricing", "offers", "growth"],
  description:
    "Should you offer a money-back guarantee? Profit with and without the guarantee per 100 visitors, the break-even refund rate, and a verdict with the number to hold the guarantee to. Offline arithmetic. Send aov_usd=, margin_pct=, current_conversion_pct=, conversion_lift_pct=, refund_rate_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-guarantee-economics-preview.",
  params: {
    aov_usd: { description: "average order value, USD" },
    margin_pct: { description: "gross margin per order, percent" },
    current_conversion_pct: { description: "visitor to customer conversion without the guarantee, percent" },
    conversion_lift_pct: { description: "relative conversion lift the guarantee is expected to add, percent" },
    refund_rate_pct: { description: "share of orders refunded under the guarantee, percent" },
  },
  required: ["aov_usd", "margin_pct", "current_conversion_pct", "conversion_lift_pct", "refund_rate_pct"],
  exampleQuery: { aov_usd: "50", margin_pct: "60", current_conversion_pct: "2", conversion_lift_pct: "25", refund_rate_pct: "8" },
  outputSchema: { type: "object", properties: { profit_delta_per_100_visitors_usd: { type: "number" }, "orders_per_100_visitors_now": { "type": "number" }, "orders_with_guarantee": { "type": "number" }, "profit_now_usd": { "type": "number" }, "profit_with_guarantee_usd": { "type": "number" }, "breakeven_refund_rate_pct": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "orders_per_100_visitors_now": 2,
      "orders_with_guarantee": 2.5,
      "profit_now_usd": 60,
      "profit_with_guarantee_usd": 69,
      "profit_delta_per_100_visitors_usd": 9,
      "breakeven_refund_rate_pct": 20,
      "money_note": "2.5 orders with the guarantee vs 2 without: profit $69 vs $60 per 100 visitors, break-even refunds at 20%",
      "action": "the guarantee pays: +25% lift turns 2 orders into 2.5, and refunds of 8% still leave $9 more profit per 100 visitors; you could absorb refunds up to 20% before it turns against you"
    },
  validate(q) {
    for (const k of ["aov_usd", "margin_pct", "current_conversion_pct", "conversion_lift_pct", "refund_rate_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const aov = Number(q.aov_usd);
    const margin = Number(q.margin_pct);
    const conv = Number(q.current_conversion_pct);
    const lift = Number(q.conversion_lift_pct);
    const refund = Number(q.refund_rate_pct);
    if (!Number.isFinite(aov) || aov <= 0) return { ok: false, error: "aov_usd_invalid" };
    if (!Number.isFinite(margin) || margin <= 0 || margin > 100) return { ok: false, error: "margin_pct_must_be_1_to_100" };
    if (!Number.isFinite(conv) || conv <= 0 || conv > 100) return { ok: false, error: "current_conversion_pct_must_be_above_0_up_to_100" };
    if (!Number.isFinite(lift) || lift < 0) return { ok: false, error: "conversion_lift_pct_invalid" };
    if (!Number.isFinite(refund) || refund < 0 || refund > 100) return { ok: false, error: "refund_rate_pct_must_be_0_to_100" };
    return { ok: true, value: { aov, margin, conv, lift, refund } };
  },
  async run(v) {
    const ordersNow = r2(100 * v.conv / 100);
    const ordersG = r2(ordersNow * (1 + v.lift / 100));
    const profitNow = r2(ordersNow * v.aov * v.margin / 100);
    const keptG = r2(ordersG * (1 - v.refund / 100));
    const profitG = r2(keptG * v.aov * v.margin / 100);
    const delta = r2(profitG - profitNow);
    // break-even refund rate: kept orders * aov * margin == profitNow
    const be = r2((1 - (ordersNow / ordersG)) * 100);
    let action;
    if (delta > 0) {
      action = `the guarantee pays: +${r2((v.lift))}% lift turns ${ordersNow} orders into ${ordersG}, and refunds of ${v.refund}% still leave $${r2(delta)} more profit per 100 visitors; you could absorb refunds up to ${be}% before it turns against you`;
    } else if (delta === 0) {
      action = `dead even: the lift is worth exactly what the refunds cost at a ${v.refund}% refund rate; break-even is ${be}%, so tighten refund handling or shop the lift before you lean on it`;
    } else {
      action = `the refunds eat the lift: profit drops $${r2(Math.abs(delta))} per 100 visitors at a ${v.refund}% refund rate; the guarantee only breaks even at ${be}%, so fix the product or the promise first`;
    }
    return { ok: true, result: {
      orders_per_100_visitors_now: ordersNow,
      orders_with_guarantee: ordersG,
      profit_now_usd: profitNow,
      profit_with_guarantee_usd: profitG,
      profit_delta_per_100_visitors_usd: delta,
      breakeven_refund_rate_pct: be,
      money_note: `${ordersG} orders with the guarantee vs ${ordersNow} without: profit $${profitG} vs $${profitNow} per 100 visitors, break-even refunds at ${be}%`,
      action,
    } };
  },
};
