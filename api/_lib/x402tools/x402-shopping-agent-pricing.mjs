// x402-shopping-agent-pricing: is your endpoint priced for retail agents?
// News (Black Friday 2026 study, reported 2026-11-30 via CoinDesk/Accertify
// + Allium): AI shopping agents placed orders at 55% of the online retailers
// in the fraud-prevention sample, yet accounted for well under 1% of
// purchases. Allium counted 68.3 million agent payments in Q3 worth $3.7
// million total - about 5 cents per payment. The retail-agent rail mostly
// fills regular web pages or card rails (Stripe Link style), so x402
// machine demand and retail-agent demand are different markets.
// This tool grades whether a seller's price and audience fit the retail
// agent channel or should stay machine-focused. Deterministic, offline.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep d).

const NEWS_ANCHORS = "news anchors (CoinDesk/Accertify Black Friday sample + Allium Q3, reported 2026-11-30): shopping agents ordered at 55% of sampled retailers but made under 1% of purchases; 68.3 million agent payments in Q3 worth $3.7M total, about $0.05 each; retail-agent payments mostly run through stores' normal pages and card rails, not x402";

const AGENT_AVG_PAYMENT_USD = 0.05;
const BF_PURCHASE_SHARE_PCT = 1;

function shoppingPricing(v) {
  const retail = v.retail_audience === 1;
  const price_ok = v.price_usd <= AGENT_AVG_PAYMENT_USD;
  const conv_ok = v.expected_agent_conversion_pct <= BF_PURCHASE_SHARE_PCT;
  const machine_ok = v.machine_settlements_30d >= 50;

  const checks = [
    {
      check: "price_band_vs_agent_avg",
      pass: price_ok,
      note: price_ok
        ? `price $${v.price_usd} is inside the $0.05 average agent payment (Allium Q3: 68.3M payments / $3.7M) - agents can actually afford this call`
        : `price $${v.price_usd} is ${Math.round(v.price_usd / AGENT_AVG_PAYMENT_USD)}x the $0.05 average agent payment - an agent budget traveling the ecosystem will skip you`,
    },
    {
      check: "conversion_realism",
      pass: conv_ok,
      note: conv_ok
        ? `expected agent conversion ${v.expected_agent_conversion_pct}% respects the Black Friday ceiling (under 1% of purchases at 55% retailer coverage)`
        : `expected agent conversion ${v.expected_agent_conversion_pct}% is above the under-1% Black Friday ceiling - forecasts built on it will miss`,
    },
    {
      check: "retail_audience",
      pass: retail,
      note: retail
        ? "you report retail shoppers among your buyers - the agent channel reaches stores' normal pages and card rails, so your product must live where agents land"
        : "no retail audience - your buyers are machines, and machines settle on x402 without the retail-agent detour",
    },
    {
      check: "machine_demand_fallback",
      pass: machine_ok,
      note: machine_ok
        ? `${v.machine_settlements_30d} machine settlements in 30 days - you have paying demand independent of the retail-agent hype cycle`
        : `${v.machine_settlements_30d} machine settlements in 30 days is thin - pivoting to retail agents before the machine rail sells is a second unproven bet`,
    },
  ];

  let verdict, money_note, action;
  if (v.machine_settlements_30d < 10) {
    verdict = "fix_machine_rail_first";
    money_note = `${v.machine_settlements_30d} machine settlements in 30 days means your current rail has no proven demand - retail agents ordered at 55% of retailers but bought under 1%, so chasing them now doubles the bet`;
    action = "grow machine settlements past 100 in 30 days first; retail-agent work is a pivot, not a rescue";
  } else if (retail && price_ok && conv_ok && machine_ok) {
    verdict = "retail_viable";
    money_note = `price inside the $0.05 agent average, conversion under the 1% Black Friday ceiling, ${v.machine_settlements_30d} machine settlements backing you, and a retail audience - this is the profile that survives when agents shop`;
    action = "list on retail-agent surfaces with per-call pricing at or under $0.05, measure agent conversion separately, and keep the machine rail funded - under 1% purchase share means retail is upside, not a base case";
  } else if (retail && !price_ok) {
    verdict = "price_mismatch";
    money_note = `retail agents average $0.05 per payment ecosystem-wide; your $${v.price_usd} is ${Math.round(v.price_usd / AGENT_AVG_PAYMENT_USD)}x that - the channel exists (55% retailer coverage) but purchases under 1%, and high prices guarantee you are skipped`;
    action = "split the product: a sub-$0.05 per-call agent tier for discovery and checks, your normal price for the human checkout the agent hands off to";
  } else {
    verdict = "keep_machine_focus";
    money_note = `${v.machine_settlements_30d} machine settlements in 30 days and no retail audience - the Black Friday data shows retail agents rarely complete purchases (under 1%), so your machine demand is the reliable line`;
    action = "stay machine-focused, watch agent-order rates at retailers for evidence the under-1% ceiling lifts, and revisit if a retail buyer appears";
  }

  const headline = `shopping agent pricing: price $${v.price_usd}, retail audience ${retail ? "yes" : "no"}, conversion ${v.expected_agent_conversion_pct}% - verdict ${verdict}`;

  return {
    price_usd: v.price_usd,
    agent_avg_payment_usd: AGENT_AVG_PAYMENT_USD,
    black_friday_purchase_share_pct: BF_PURCHASE_SHARE_PCT,
    retail_audience: retail,
    expected_agent_conversion_pct: v.expected_agent_conversion_pct,
    machine_settlements_30d: v.machine_settlements_30d,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: fix_machine_rail_first (machine settlements < 10), retail_viable (retail audience, price <= 0.05, conversion <= 1%, machine >= 50), price_mismatch (retail audience, price > 0.05), keep_machine_focus (rest).`,
  };
}

export const x402ShoppingAgentPricingTool = {
  slug: "x402-shopping-agent-pricing",
  path: "/api/x402/x402-shopping-agent-pricing",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Shopping Agent Pricing",
  tags: ["x402", "agent-commerce", "apis"],
  description: "Use when you need to price for shopping agents - Black Friday data showed agents ordered at 55% of sampled retailers but made under 1% of purchases, while the average agent payment is about $0.05 (Allium Q3: 68.3M payments, $3.7M), so price and conversion math decide if retail agents are a market. Send price_usd=, retail_audience=, expected_agent_conversion_pct=, machine_settlements_30d= to x402-shopping-agent-pricing. $0.002 on Base.",
  params: {
    price_usd: { description: "your price per call or per purchase in USD, number, required" },
    retail_audience: { description: "1 if retail shoppers are among your buyers, else 0, required" },
    expected_agent_conversion_pct: { description: "share of agent visits you expect to convert to purchases, percent 0-100, required" },
    machine_settlements_30d: { description: "settled machine (x402) calls in 30 days, integer, required" },
  },
  required: ["price_usd", "retail_audience", "expected_agent_conversion_pct", "machine_settlements_30d"],
  exampleQuery: {
    price_usd: "0.04",
    retail_audience: "1",
    expected_agent_conversion_pct: "1",
    machine_settlements_30d: "90",
  },
  outputSchema: {
    type: "object",
    properties: {
      price_usd: { type: "number" },
      agent_avg_payment_usd: { type: "number" },
      black_friday_purchase_share_pct: { type: "number" },
      retail_audience: { type: "boolean" },
      expected_agent_conversion_pct: { type: "number" },
      machine_settlements_30d: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["price_usd", "agent_avg_payment_usd", "black_friday_purchase_share_pct", "retail_audience", "expected_agent_conversion_pct", "machine_settlements_30d", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    price_usd: 0.04,
    agent_avg_payment_usd: 0.05,
    black_friday_purchase_share_pct: 1,
    retail_audience: true,
    expected_agent_conversion_pct: 1,
    machine_settlements_30d: 90,
    checks: [
      { check: "price_band_vs_agent_avg", pass: true, note: "price $0.04 is inside the $0.05 average agent payment (Allium Q3: 68.3M payments / $3.7M) - agents can actually afford this call" },
      { check: "conversion_realism", pass: true, note: "expected agent conversion 1% respects the Black Friday ceiling (under 1% of purchases at 55% retailer coverage)" },
      { check: "retail_audience", pass: true, note: "you report retail shoppers among your buyers - the agent channel reaches stores' normal pages and card rails, so your product must live where agents land" },
      { check: "machine_demand_fallback", pass: true, note: "90 machine settlements in 30 days - you have paying demand independent of the retail-agent hype cycle" },
    ],
    verdict: "retail_viable",
    money_note: "price inside the $0.05 agent average, conversion under the 1% Black Friday ceiling, 90 machine settlements backing you, and a retail audience - this is the profile that survives when agents shop",
    action: "list on retail-agent surfaces with per-call pricing at or under $0.05, measure agent conversion separately, and keep the machine rail funded - under 1% purchase share means retail is upside, not a base case",
    headline: "shopping agent pricing: price $0.04, retail audience yes, conversion 1% - verdict retail_viable",
    formula_note: "news anchors (CoinDesk/Accertify Black Friday sample + Allium Q3, reported 2026-11-30): shopping agents ordered at 55% of sampled retailers but made under 1% of purchases; 68.3 million agent payments in Q3 worth $3.7M total, about $0.05 each; retail-agent payments mostly run through stores' normal pages and card rails, not x402. verdict priority: fix_machine_rail_first (machine settlements < 10), retail_viable (retail audience, price <= 0.05, conversion <= 1%, machine >= 50), price_mismatch (retail audience, price > 0.05), keep_machine_focus (rest).",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const price = num("price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const retail = num("retail_audience", { int: true, min: 0, max: 1 });
    if (!retail.ok) return retail;
    const conv = num("expected_agent_conversion_pct", { min: 0, max: 100 });
    if (!conv.ok) return conv;
    const machine = num("machine_settlements_30d", { int: true, min: 0, max: 100000000 });
    if (!machine.ok) return machine;
    return { ok: true, value: { price_usd: price.n, retail_audience: retail.n, expected_agent_conversion_pct: conv.n, machine_settlements_30d: machine.n } };
  },
  run(v) {
    return shoppingPricing(v);
  },
};
