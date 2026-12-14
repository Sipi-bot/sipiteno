// x402-free-credit-breakeven: before you hand out free credits to win
// users, price the giveaway. Free credits times price per call is the
// cost of every signup; a paying user's paid calls must repay it.
// The conversion you actually have against the conversion you need,
// and a verdict on whether the free tier pays for itself. Offline
// arithmetic. Send free_credits_per_user=, price_per_call_usd=,
// paid_calls_per_user=, conversion_pct=. $0.002 USDC on Base.
// Preview at /api/x402/x402-free-credit-breakeven-preview.

const r6 = (x) => Math.round(x * 1000000) / 1000000;
const r2 = (x) => Math.round(x * 100) / 100;

export const freeCreditBreakevenTool = {
  slug: "x402-free-credit-breakeven",
  path: "/api/x402/x402-free-credit-breakeven",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Free Credit Breakeven",
  tags: ["growth", "pricing", "unit-economics"],
  description:
    "Price the free tier before you launch it: free credits times price per call is the cost of every signup, paid calls per user repay it, and your real conversion against the breakeven conversion says whether the funnel pays for itself. Offline arithmetic. Send free_credits_per_user=, price_per_call_usd=, paid_calls_per_user=, conversion_pct=. $0.002 USDC on Base. Preview at /api/x402/x402-free-credit-breakeven-preview.",
  params: {
    free_credits_per_user: { description: "free calls given to every new user" },
    price_per_call_usd: { description: "list price per call, USD" },
    paid_calls_per_user: { description: "expected paid calls per converting user" },
    conversion_pct: { description: "share of signups who convert to paying, percent" },
  },
  required: ["free_credits_per_user", "price_per_call_usd", "paid_calls_per_user", "conversion_pct"],
  exampleQuery: { free_credits_per_user: "10", price_per_call_usd: "0.01", paid_calls_per_user: "100", conversion_pct: "8" },
  outputSchema: { type: "object", properties: { breakeven_conversion_pct: { type: "number" }, "cost_per_signup_usd": { "type": "number" }, "revenue_per_paying_user_usd": { "type": "number" }, "actual_conversion_pct": { "type": "number" }, "funnel_status": { "type": "string" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "cost_per_signup_usd": 0.1,
      "revenue_per_paying_user_usd": 1,
      "breakeven_conversion_pct": 10,
      "actual_conversion_pct": 8,
      "funnel_status": "burning",
      "money_note": "each signup costs $0.1 in free credits; a paying user brings $1, so conversion must reach 10% to break even and yours is 8%",
      "action": "free tier is a money pit at 8%: cut free credits to 8 or lift paid calls per user to 125"
    },
  validate(q) {
    for (const k of ["free_credits_per_user", "price_per_call_usd", "paid_calls_per_user", "conversion_pct"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
    }
    const credits = Number(q.free_credits_per_user);
    const price = Number(q.price_per_call_usd);
    const paid = Number(q.paid_calls_per_user);
    const conv = Number(q.conversion_pct);
    if (!Number.isFinite(credits) || credits < 0) return { ok: false, error: "free_credits_per_user_invalid" };
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "price_per_call_usd_invalid" };
    if (!Number.isFinite(paid) || paid < 0) return { ok: false, error: "paid_calls_per_user_invalid" };
    if (!Number.isFinite(conv) || conv < 0 || conv > 100) return { ok: false, error: "conversion_pct_invalid" };
    return { ok: true, value: { credits, price, paid, conv } };
  },
  async run(v) {
    const costPerSignup = r6(v.credits * v.price);
    const revenuePerPaying = r6(v.paid * v.price);
    const breakevenConv = v.paid > 0 ? Math.round((v.credits / v.paid) * 1000) / 10 : 100;
    if (v.paid === 0 || v.conv < breakevenConv) {
      return { ok: true, result: {
        cost_per_signup_usd: costPerSignup, revenue_per_paying_user_usd: revenuePerPaying,
        breakeven_conversion_pct: breakevenConv, actual_conversion_pct: v.conv,
        funnel_status: "burning",
        money_note: `each signup costs $${costPerSignup} in free credits; a paying user brings $${revenuePerPaying}, so conversion must reach ${breakevenConv}% to break even and yours is ${v.conv}%`,
        action: `free tier is a money pit at ${v.conv}%: cut free credits to ${Math.ceil(v.paid * v.conv / 100)} or lift paid calls per user to ${Math.ceil(v.credits / (v.conv / 100))}`,
      } };
    }
    return { ok: true, result: {
      cost_per_signup_usd: costPerSignup, revenue_per_paying_user_usd: revenuePerPaying,
      breakeven_conversion_pct: breakevenConv, actual_conversion_pct: v.conv,
      funnel_status: "self-funding",
      money_note: `each signup costs $${costPerSignup} in free credits; a paying user brings $${revenuePerPaying}, conversion ${v.conv}% is at or above the ${breakevenConv}% breakeven, so the funnel pays for itself`,
      action: `free tier is self-funding at ${v.conv}% vs ${breakevenConv}% breakeven: scale signups before raising the giveaway`,
    } };
  },
};
