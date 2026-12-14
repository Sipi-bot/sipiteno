// x402-price-anchor: what a high-priced anchor option is worth next to
// your main offer. It shows expected extra orders and revenue from a
// given anchor lift, checks your anchor is priced high enough to pull
// perception (2.5x rule), and gives a verdict. Offline arithmetic.
// Send traffic_count=, mid_price_usd=, high_price_usd=,
// mid_conversion_pct=, anchor_lift_pct=. $0.002 USDC on Base. Preview
// at /api/x402/x402-price-anchor-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const priceAnchorTool = {
  slug: "x402-price-anchor",
  path: "/api/x402/x402-price-anchor",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Price Anchor",
  tags: ["pricing", "offers", "growth"],
  description:
    "x402 price anchor calculator: What a high-priced anchor option is worth next to your main offer: expected extra orders and revenue from a given anchor lift, whether your anchor is priced high enough to pull perception (2.5x rule), and a verdict. Offline arithmetic. Send traffic_count=, mid_price_usd=, high_price_usd=, mid_conversion_pct=, anchor_lift_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-price-anchor-preview.",
  params: {
    traffic_count: { description: "visitors over the period" },
    mid_price_usd: { description: "price of your main offer, USD" },
    high_price_usd: { description: "price of the anchor option shown next to it, USD" },
    mid_conversion_pct: { description: "current conversion on the main offer, percent" },
    anchor_lift_pct: { description: "relative conversion lift expected from anchoring, percent" },
  },
  required: ["traffic_count", "mid_price_usd", "high_price_usd", "mid_conversion_pct", "anchor_lift_pct"],
  exampleQuery: { traffic_count: "1000", mid_price_usd: "97", high_price_usd: "297", mid_conversion_pct: "3", anchor_lift_pct: "15" },
  outputSchema: { type: "object", properties: { extra_revenue_usd: { type: "number" }, "orders_now": { "type": "number" }, "orders_with_anchor": { "type": "number" }, "revenue_now_usd": { "type": "number" }, "revenue_with_anchor_usd": { "type": "number" }, "anchor_to_mid_ratio": { "type": "number" }, "suggested_anchor_usd": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "orders_now": 30,
      "orders_with_anchor": 34.5,
      "revenue_now_usd": 2910,
      "revenue_with_anchor_usd": 3346.5,
      "extra_revenue_usd": 436.5,
      "anchor_to_mid_ratio": 3.06,
      "suggested_anchor_usd": 242.5,
      "money_note": "34.5 orders with the anchor vs 30 without: revenue $3346.5 vs $2910, extra $436.5, anchor at 3.06x (rule: 2.5x, suggested $242.5)",
      "action": "the anchor pays: it is free to show, and a 15% lift turns 30 orders into 34.5, worth $436.5 extra over the period; keep the anchor at 3.06x and never sell the anchor itself quietly"
    },
  validate(q) {
    for (const k of ["traffic_count", "mid_price_usd", "high_price_usd", "mid_conversion_pct", "anchor_lift_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const traffic = Number(q.traffic_count);
    const mid = Number(q.mid_price_usd);
    const high = Number(q.high_price_usd);
    const conv = Number(q.mid_conversion_pct);
    const lift = Number(q.anchor_lift_pct);
    if (!Number.isFinite(traffic) || traffic <= 0) return { ok: false, error: "traffic_count_invalid" };
    if (!Number.isFinite(mid) || mid <= 0) return { ok: false, error: "mid_price_usd_invalid" };
    if (!Number.isFinite(high) || high <= 0) return { ok: false, error: "high_price_usd_invalid" };
    if (!Number.isFinite(conv) || conv <= 0 || conv > 100) return { ok: false, error: "mid_conversion_pct_must_be_above_0_up_to_100" };
    if (!Number.isFinite(lift) || lift < 0) return { ok: false, error: "anchor_lift_pct_invalid" };
    return { ok: true, value: { traffic, mid, high, conv, lift } };
  },
  async run(v) {
    const ordersNow = r2(v.traffic * v.conv / 100);
    const revNow = r2(ordersNow * v.mid);
    const ordersA = r2(ordersNow * (1 + v.lift / 100));
    const revA = r2(ordersA * v.mid);
    const extra = r2(revA - revNow);
    const ratio = r2(v.high / v.mid);
    const anchored = ratio >= 2.5;
    const suggested = r2(v.mid * 2.5);
    let action;
    if (!anchored) {
      action = `your anchor is too cheap to anchor: at $${v.high} it sits only ${ratio}x your offer, so it reads as another option instead of a ceiling; price the anchor at $${suggested} or more, then any lift is pure upside`;
    } else if (extra > 0) {
      action = `the anchor pays: it is free to show, and a ${v.lift}% lift turns ${ordersNow} orders into ${ordersA}, worth $${extra} extra over the period; keep the anchor at ${ratio}x and never sell the anchor itself quietly`;
    } else {
      action = `no measurable lift yet: the anchor costs nothing to display, so test it for a full week before judging, and make sure it is actually visible next to the buy button at ${ratio}x`;
    }
    return { ok: true, result: {
      orders_now: ordersNow,
      orders_with_anchor: ordersA,
      revenue_now_usd: revNow,
      revenue_with_anchor_usd: revA,
      extra_revenue_usd: extra,
      anchor_to_mid_ratio: ratio,
      suggested_anchor_usd: suggested,
      money_note: `${ordersA} orders with the anchor vs ${ordersNow} without: revenue $${revA} vs $${revNow}, extra $${extra}, anchor at ${ratio}x (rule: 2.5x, suggested $${suggested})`,
      action,
    } };
  },
};
