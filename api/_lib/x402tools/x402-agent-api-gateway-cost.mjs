// x402-agent-api-gateway-cost: AWS API Gateway per-call analog for agentic
// economy - how much of the per-call bill is bot traffic that should hit a
// private endpoint? Calls x price with unauthenticated waste, returning
// lock_private / usage_plans / gateway_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function apiGatewayCost(v) {
  const base_cost_usd = round2((v.calls_monthly / 1_000_000) * v.price_per_million_usd);
  const bot_calls = Math.round(v.calls_monthly * (v.unauth_pct / 100));
  const bot_waste_usd = round2((bot_calls / 1_000_000) * v.price_per_million_usd);
  let verdict;
  if (v.unauth_pct >= 50) verdict = "lock_private";
  else if (v.calls_monthly > 10_000_000) verdict = "usage_plans";
  else verdict = "gateway_healthy";
  const copy = {
    lock_private: {
      money_note: "api gateway: half or more of billed calls are unauthenticated scrapers hammering a public endpoint",
      action: "require API keys on every route and throttle unknown clients at the gateway, not the wallet",
    },
    usage_plans: {
      money_note: "api gateway: past ten million calls a month, per-call pricing loses to committed usage plans",
      action: "move steady traffic to a discounted usage plan and keep pay-per-call for spikes only",
    },
    gateway_healthy: {
      money_note: "api gateway: unauthenticated share and volume tier are in a sane band",
      action: "no action needed; re-check when call volume doubles",
    },
  };
  const headline = `${verdict}: ${base_cost_usd.toFixed(2)} USD/month on ${v.calls_monthly.toLocaleString("en-US")} calls (${v.unauth_pct} percent unauthenticated worth ${bot_waste_usd.toFixed(2)})`;
  return {
    base_cost_usd,
    bot_calls,
    bot_waste_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const apiGatewayCostTool = {
  slug: "x402-agent-api-gateway-cost",
  path: "/api/x402/x402-agent-api-gateway-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent API Gateway Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-api-gateway-cost: how much of the per-call gateway bill is unauthenticated bot traffic? Calls x price with waste share, returning lock_private / usage_plans / gateway_healthy. Params: calls_monthly= (required), price_per_million_usd=, unauth_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    calls_monthly: { description: "gateway calls per month, required" },
    price_per_million_usd: { description: "price per million calls, default 3.5" },
    unauth_pct: { description: "percent of calls without API keys 0-100, default 30" },
  },
  required: ["calls_monthly"],
  exampleQuery: { calls_monthly: "2000000", price_per_million_usd: "3.5", unauth_pct: "55" },
  outputSchema: { type: "object", properties: { base_cost_usd: { type: "number" }, bot_calls: { type: "number" }, bot_waste_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "base_cost_usd", "bot_waste_usd"] },
  outputExample: {
    base_cost_usd: 7,
    bot_calls: 1100000,
    bot_waste_usd: 3.85,
    verdict: "lock_private",
    money_note: "api gateway: half or more of billed calls are unauthenticated scrapers hammering a public endpoint",
    headline: "lock_private: 7.00 USD/month on 2,000,000 calls (55 percent unauthenticated worth 3.85)",
    action: "require API keys on every route and throttle unknown clients at the gateway, not the wallet",
  },
  validate(q) {
    const calls_monthly = Number(q?.calls_monthly);
    if (!Number.isInteger(calls_monthly) || calls_monthly < 1) return { ok: false, error: "CALLS_MONTHLY_INVALID (integer >= 1)" };
    const price_per_million_usd = q.price_per_million_usd !== undefined && q.price_per_million_usd !== "" ? Number(q.price_per_million_usd) : 3.5;
    if (!Number.isFinite(price_per_million_usd) || price_per_million_usd <= 0) return { ok: false, error: "PRICE_PER_MILLION_USD_INVALID (positive number)" };
    const unauth_pct = q.unauth_pct !== undefined && q.unauth_pct !== "" ? Number(q.unauth_pct) : 30;
    if (!Number.isFinite(unauth_pct) || unauth_pct < 0 || unauth_pct > 100) return { ok: false, error: "UNAUTH_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { calls_monthly, price_per_million_usd, unauth_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return apiGatewayCost(w.value);
  },
};

export default apiGatewayCostTool;
