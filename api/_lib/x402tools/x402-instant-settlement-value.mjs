// x402-instant-settlement-value: what is the working-capital value of
// instant stablecoin settlement versus card rails that settle in N days?
// The float cost of waiting and a verdict, returning switch_instant /
// split_rails / keep_cards.

const round2 = (n) => Math.round(n * 100) / 100;

function instantSettlementValue(v) {
  const float_cost_month_usd = round2(v.revenue_month_usd * v.card_settlement_days / 365 * v.apr_pct / 100);
  let verdict;
  if (float_cost_month_usd > 2 * v.instant_cost_usd_month) verdict = "switch_instant";
  else if (v.instant_cost_usd_month > 2 * float_cost_month_usd) verdict = "keep_cards";
  else verdict = "split_rails";
  const copy = {
    switch_instant: {
      money_note:
        "instant settlement value: the cost of waiting on card settlement is at least twice the cost of instant rails - every settlement day is rent you pay for nothing",
      action:
        "move the highest-volume products to instant stablecoin settlement first, keep cards for buyer preference, and re-run this tool after a month of real volumes",
    },
    keep_cards: {
      money_note:
        "instant settlement value: instant rails cost at least twice the float they recover - the waiting is cheap at your revenue, rate and settlement lag",
      action:
        "stay on cards for now, revisit when revenue doubles or rates rise, and re-run this tool each quarter - the math flips fast at scale",
    },
    split_rails: {
      money_note:
        "instant settlement value: float cost and instant-rail cost are within 2x of each other - the answer is a mix, not a switch",
      action:
        "split by buyer: instant rails where agents or crypto-native buyers pay, cards for everyone else, and re-run this tool per product line for sharper splits",
    },
  };
  const headline = `instant settlement value: ${v.revenue_month_usd} USD/month held ${v.card_settlement_days} days at ${v.apr_pct}% APR burns ${float_cost_month_usd} USD/month of working capital versus ${v.instant_cost_usd_month} USD/month for instant rails`;
  return {
    float_cost_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "float_cost_month_usd = revenue_month_usd * card_settlement_days/365 * apr_pct/100; verdict = switch_instant if float_cost_month_usd > 2*instant_cost_usd_month, keep_cards if instant_cost_usd_month > 2*float_cost_month_usd, else split_rails.",
  };
}

export const instantSettlementValueTool = {
  slug: "x402-instant-settlement-value",
  path: "/api/x402/x402-instant-settlement-value",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Instant Settlement Value",
  tags: ["payments", "agentic-commerce", "cost"],
  description:
    "x402-instant-settlement-value: what is the working-capital value of instant stablecoin settlement versus card rails that settle in N days? The float cost of waiting and a verdict, returning switch_instant / split_rails / keep_cards. Params: revenue_month_usd=, card_settlement_days=, apr_pct=, instant_cost_usd_month= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    revenue_month_usd: { description: "USD revenue that would settle instantly instead of after card settlement, required" },
    card_settlement_days: { description: "days a card payout takes to reach your account, required" },
    apr_pct: { description: "your annual cost of capital or APR, 0-100, required" },
    instant_cost_usd_month: { description: "USD monthly cost of instant rails (gas, processor fees), required" },
  },
  required: [
    "revenue_month_usd",
    "card_settlement_days",
    "apr_pct",
    "instant_cost_usd_month",
  ],
  exampleQuery: {
    revenue_month_usd: "50000",
    card_settlement_days: "30",
    apr_pct: "12",
    instant_cost_usd_month: "50",
  },
  outputSchema: {
    type: "object",
    properties: {
      float_cost_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "float_cost_month_usd"],
  },
  outputExample: {
    float_cost_month_usd: 493.15,
    verdict: "switch_instant",
    money_note:
      "instant settlement value: the cost of waiting on card settlement is at least twice the cost of instant rails - every settlement day is rent you pay for nothing",
    headline:
      "instant settlement value: 50000 USD/month held 30 days at 12% APR burns 493.15 USD/month of working capital versus 50 USD/month for instant rails",
    action:
      "move the highest-volume products to instant stablecoin settlement first, keep cards for buyer preference, and re-run this tool after a month of real volumes",
    formula_note:
      "float_cost_month_usd = revenue_month_usd * card_settlement_days/365 * apr_pct/100; verdict = switch_instant if float_cost_month_usd > 2*instant_cost_usd_month, keep_cards if instant_cost_usd_month > 2*float_cost_month_usd, else split_rails.",
  },
  validate(q) {
    const revenue_month_usd = Number(q?.revenue_month_usd);
    if (!Number.isFinite(revenue_month_usd) || revenue_month_usd < 0) return { ok: false, error: "REVENUE_MONTH_USD_INVALID (number >= 0)" };
    const card_settlement_days = Number(q?.card_settlement_days);
    if (!Number.isFinite(card_settlement_days) || card_settlement_days < 0 || card_settlement_days > 365) return { ok: false, error: "CARD_SETTLEMENT_DAYS_INVALID (number 0-365)" };
    const apr_pct = Number(q?.apr_pct);
    if (!Number.isFinite(apr_pct) || apr_pct < 0 || apr_pct > 100) return { ok: false, error: "APR_PCT_INVALID (number 0-100)" };
    const instant_cost_usd_month = Number(q?.instant_cost_usd_month);
    if (!Number.isFinite(instant_cost_usd_month) || instant_cost_usd_month < 0) return { ok: false, error: "INSTANT_COST_USD_MONTH_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        revenue_month_usd,
        card_settlement_days,
        apr_pct,
        instant_cost_usd_month,
      },
    };
  },
  run(v) {
    const check = instantSettlementValueTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return instantSettlementValue(check.value);
  },
};
