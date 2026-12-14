// x402-ad-breakeven: the most you can pay for traffic without losing
// money. From price, margin, and your funnel rates it returns max CPA
// (per customer), max CPL (per lead), max CPC (per click), the ROAS
// floor, and a safe target at a 50% profit buffer, so you can set ad
// bids before you spend. Offline arithmetic. Send price_usd=,
// margin_pct=, click_to_lead_pct=, lead_to_customer_pct=. $0.002 USDC
// on Base. Preview at /api/x402/x402-ad-breakeven-preview.

const r2 = (x) => Math.round(x * 100) / 100;

export const adBreakevenTool = {
  slug: "x402-ad-breakeven",
  path: "/api/x402/x402-ad-breakeven",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Ad Breakeven",
  tags: ["ads", "unit-economics", "growth"],
  description:
    "x402 ad breakeven calculator: The most you can pay for traffic without losing money: max CPA per customer, max CPL per lead, max CPC per click, the ROAS floor, and a safe target at a 50% profit buffer, so you can set ad bids before you spend. Offline arithmetic. Send price_usd=, margin_pct=, click_to_lead_pct=, lead_to_customer_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-ad-breakeven-preview.",
  params: {
    price_usd: { description: "price of what you sell per customer, USD" },
    margin_pct: { description: "gross margin per sale, percent" },
    click_to_lead_pct: { description: "clicks that become leads, percent" },
    lead_to_customer_pct: { description: "leads that become customers, percent" },
  },
  required: ["price_usd", "margin_pct", "click_to_lead_pct", "lead_to_customer_pct"],
  exampleQuery: { price_usd: "500", margin_pct: "60", click_to_lead_pct: "10", lead_to_customer_pct: "20" },
  outputSchema: { type: "object", properties: { max_cpc_usd: { type: "number" }, "max_cpa_usd": { "type": "number" }, "max_cpl_usd": { "type": "number" }, "safe_target_cpa_usd": { "type": "number" }, "safe_target_cpc_usd": { "type": "number" }, "roas_floor_x": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "max_cpa_usd": 300,
      "max_cpl_usd": 60,
      "max_cpc_usd": 6,
      "safe_target_cpa_usd": 150,
      "safe_target_cpc_usd": 3,
      "roas_floor_x": 1.67,
      "money_note": "break-even $300/customer, $60/lead, $6/click; safe bid $150 CPA ($3 CPC); ROAS floor 1.67x",
      "action": "fat margins buy traffic: break-even is $300 per customer, so bid to $150 ($3 per click) and you still keep half the margin even on losing ad sets; the ROAS floor is 1.67x, anything above it is profit"
    },
  validate(q) {
    for (const k of ["price_usd", "margin_pct", "click_to_lead_pct", "lead_to_customer_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const price = Number(q.price_usd);
    const margin = Number(q.margin_pct);
    const c2l = Number(q.click_to_lead_pct);
    const l2c = Number(q.lead_to_customer_pct);
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_usd_invalid" };
    if (!Number.isFinite(margin) || margin <= 0 || margin > 100) return { ok: false, error: "margin_pct_must_be_1_to_100" };
    if (!Number.isFinite(c2l) || c2l <= 0 || c2l > 100) return { ok: false, error: "click_to_lead_pct_must_be_above_0_up_to_100" };
    if (!Number.isFinite(l2c) || l2c <= 0 || l2c > 100) return { ok: false, error: "lead_to_customer_pct_must_be_above_0_up_to_100" };
    return { ok: true, value: { price, margin, c2l, l2c } };
  },
  async run(v) {
    const price = Number(v.price ?? v.price_usd);
    const margin = Number(v.margin ?? v.margin_pct);
    const c2l = Number(v.c2l ?? v.click_to_lead_pct);
    const l2c = Number(v.l2c ?? v.lead_to_customer_pct);
    const maxCpa = r2(price * margin / 100);
    const maxCpl = r2(maxCpa * l2c / 100);
    const maxCpc = r2(maxCpl * c2l / 100);
    const safeCpa = r2(maxCpa * 0.5);
    const safeCpc = r2(maxCpc * 0.5);
    const roasFloor = r2(100 / margin);
    let action;
    if (margin >= 60) {
      action = `fat margins buy traffic: break-even is $${maxCpa} per customer, so bid to $${safeCpa} ($${safeCpc} per click) and you still keep half the margin even on losing ad sets; the ROAS floor is ${roasFloor}x, anything above it is profit`;
    } else if (margin >= 30) {
      action = `workable but thin: you can pay $${maxCpa} per customer at break-even, so bid only to $${safeCpa} ($${safeCpc} per click); the ROAS floor of ${roasFloor}x means weak ad sets go negative fast, watch them daily`;
    } else {
      action = `margins this thin cannot fund ads: break-even is $${maxCpa} per customer and a safe bid is just $${safeCpa}, one bad week erases it; fix the price or the cost before buying traffic, and lean on referrals and organic in the meantime`;
    }
    return { ok: true, result: {
      max_cpa_usd: maxCpa,
      max_cpl_usd: maxCpl,
      max_cpc_usd: maxCpc,
      safe_target_cpa_usd: safeCpa,
      safe_target_cpc_usd: safeCpc,
      roas_floor_x: roasFloor,
      money_note: `break-even $${maxCpa}/customer, $${maxCpl}/lead, $${maxCpc}/click; safe bid $${safeCpa} CPA ($${safeCpc} CPC); ROAS floor ${roasFloor}x`,
      action,
    } };
  },
};
