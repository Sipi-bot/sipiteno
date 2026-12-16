// x402-tool-paywall-fit: should a free API or MCP tool start charging agents?
// The infra bill of free calls, the revenue the same traffic would bring at a
// pay conversion rate, and a verdict, returning start_charging / hybrid_tier /
// keep_free.

const round2 = (n) => Math.round(n * 100) / 100;

function toolPaywallFit(v) {
  const infra_month_usd = round2(v.free_calls_month / 1000 * v.infra_cost_per_1000_usd);
  const paying_calls_month = Math.round(v.free_calls_month * v.pay_conversion_pct / 100);
  const revenue_month_usd = round2(paying_calls_month / 1000 * v.price_per_1000_usd);
  const profit_month_usd = round2(revenue_month_usd - infra_month_usd - v.overhead_usd_month);
  let verdict;
  if (revenue_month_usd > infra_month_usd && profit_month_usd <= 0) verdict = "hybrid_tier";
  else if (profit_month_usd > 0) verdict = "start_charging";
  else verdict = "keep_free";
  const copy = {
    start_charging: {
      money_note:
        "tool paywall fit: paying callers would cover the infra bill and leave profit - the free tier is a donation to whoever calls loudest",
      action:
        "add a paid tier with per-call pricing, keep a free sample quota for discovery, and re-run this tool after the first month of real conversion data",
    },
    hybrid_tier: {
      money_note:
        "tool paywall fit: payers would cover compute but not your overhead - a paid tier is viable, the free-everything model just is not",
      action:
        "split the tool: a free tier with tighter limits for discovery, a paid tier at your target price for production callers, and re-run this tool once the split has real volumes",
    },
    keep_free: {
      money_note:
        "tool paywall fit: payers would not even cover the compute of the calls they replace - at this traffic and conversion, charging adds friction for pocket change",
      action:
        "keep the tool free as a distribution asset, revisit when traffic or conversion rises an order of magnitude, and re-run this tool quarterly",
    },
  };
  const headline = `tool paywall fit: ${v.free_calls_month} free calls/month burn ${infra_month_usd} USD of infra; at a ${v.pay_conversion_pct}% pay conversion the same traffic brings ${revenue_month_usd} USD against ${v.overhead_usd_month} USD overhead, ${profit_month_usd} USD monthly profit`;
  return {
    infra_month_usd,
    paying_calls_month,
    revenue_month_usd,
    profit_month_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    formula_note:
      "infra_month_usd = free_calls_month/1000 * infra_cost_per_1000_usd; paying_calls_month = free_calls_month * pay_conversion_pct/100; revenue_month_usd = paying_calls_month/1000 * price_per_1000_usd; profit_month_usd = revenue_month_usd - infra_month_usd - overhead_usd_month; verdict = start_charging if profit_month_usd > 0, hybrid_tier if revenue_month_usd > infra_month_usd and profit_month_usd <= 0, else keep_free.",
  };
}

export const toolPaywallFitTool = {
  slug: "x402-tool-paywall-fit",
  path: "/api/x402/x402-tool-paywall-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Tool Paywall Fit",
  tags: ["agentic-commerce", "developer-tools", "cost"],
  description:
    "x402-tool-paywall-fit: should a free API or MCP tool start charging agents? The infra bill of free calls, the revenue the same traffic would bring at a pay conversion rate and a verdict, returning start_charging / hybrid_tier / keep_free. Params: free_calls_month=, infra_cost_per_1000_usd=, price_per_1000_usd=, pay_conversion_pct=, overhead_usd_month= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    free_calls_month: { description: "free calls your API or MCP tool serves per month, integer, required" },
    infra_cost_per_1000_usd: { description: "USD compute cost per 1000 calls, required" },
    price_per_1000_usd: { description: "USD you would charge per 1000 paid calls, required" },
    pay_conversion_pct: { description: "percent of callers who would pay instead of walking, 0-100, required" },
    overhead_usd_month: { description: "USD monthly overhead of running payments (billing, support, fraud), required" },
  },
  required: [
    "free_calls_month",
    "infra_cost_per_1000_usd",
    "price_per_1000_usd",
    "pay_conversion_pct",
    "overhead_usd_month",
  ],
  exampleQuery: {
    free_calls_month: "2000000",
    infra_cost_per_1000_usd: "0.10",
    price_per_1000_usd: "1.00",
    pay_conversion_pct: "20",
    overhead_usd_month: "50",
  },
  outputSchema: {
    type: "object",
    properties: {
      infra_month_usd: { type: "number" },
      paying_calls_month: { type: "number" },
      revenue_month_usd: { type: "number" },
      profit_month_usd: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["verdict", "profit_month_usd"],
  },
  outputExample: {
    infra_month_usd: 200,
    paying_calls_month: 400000,
    revenue_month_usd: 400,
    profit_month_usd: 150,
    verdict: "start_charging",
    money_note:
      "tool paywall fit: paying callers would cover the infra bill and leave profit - the free tier is a donation to whoever calls loudest",
    headline:
      "tool paywall fit: 2000000 free calls/month burn 200 USD of infra; at a 20% pay conversion the same traffic brings 400 USD against 50 USD overhead, 150 USD monthly profit",
    action:
      "add a paid tier with per-call pricing, keep a free sample quota for discovery, and re-run this tool after the first month of real conversion data",
    formula_note:
      "infra_month_usd = free_calls_month/1000 * infra_cost_per_1000_usd; paying_calls_month = free_calls_month * pay_conversion_pct/100; revenue_month_usd = paying_calls_month/1000 * price_per_1000_usd; profit_month_usd = revenue_month_usd - infra_month_usd - overhead_usd_month; verdict = start_charging if profit_month_usd > 0, hybrid_tier if revenue_month_usd > infra_month_usd and profit_month_usd <= 0, else keep_free.",
  },
  validate(q) {
    const free_calls_month = Number(q?.free_calls_month);
    if (!Number.isInteger(free_calls_month) || free_calls_month < 0) return { ok: false, error: "FREE_CALLS_MONTH_INVALID (integer >= 0)" };
    const infra_cost_per_1000_usd = Number(q?.infra_cost_per_1000_usd);
    if (!Number.isFinite(infra_cost_per_1000_usd) || infra_cost_per_1000_usd < 0) return { ok: false, error: "INFRA_COST_PER_1000_USD_INVALID (number >= 0)" };
    const price_per_1000_usd = Number(q?.price_per_1000_usd);
    if (!Number.isFinite(price_per_1000_usd) || price_per_1000_usd < 0) return { ok: false, error: "PRICE_PER_1000_USD_INVALID (number >= 0)" };
    const pay_conversion_pct = Number(q?.pay_conversion_pct);
    if (!Number.isFinite(pay_conversion_pct) || pay_conversion_pct < 0 || pay_conversion_pct > 100) return { ok: false, error: "PAY_CONVERSION_PCT_INVALID (number 0-100)" };
    const overhead_usd_month = Number(q?.overhead_usd_month);
    if (!Number.isFinite(overhead_usd_month) || overhead_usd_month < 0) return { ok: false, error: "OVERHEAD_USD_MONTH_INVALID (number >= 0)" };
    return {
      ok: true,
      value: {
        free_calls_month,
        infra_cost_per_1000_usd,
        price_per_1000_usd,
        pay_conversion_pct,
        overhead_usd_month,
      },
    };
  },
  run(v) {
    const check = toolPaywallFitTool.validate(v);
    if (!check.ok) throw new Error(check.error);
    return toolPaywallFit(check.value);
  },
};
