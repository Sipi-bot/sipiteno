// x402-agent-maps-cost: Google-Maps-API-bill-shock analog for agentic
// economy - what does geocoding and places data cost the agent? Base calls
// plus premium-endpoint share at the multiplier with duplicate-call waste,
// returning drop_premium / cache_geocode / maps_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function mapsCost(v) {
  const base_cost_usd = round2(v.calls_per_month * (1 - v.premium_pct / 100) * v.price_per_call_usd);
  const premium_cost_usd = round2(v.calls_per_month * (v.premium_pct / 100) * v.price_per_call_usd * v.premium_multiplier);
  const wasted_usd = round2(v.calls_per_month * (v.duplicate_pct / 100) * v.price_per_call_usd);
  const total_monthly_usd = round2(base_cost_usd + premium_cost_usd + wasted_usd);
  const premium_share_pct = total_monthly_usd > 0 ? round2((premium_cost_usd / total_monthly_usd) * 100) : 0;
  let verdict;
  if (premium_cost_usd > 0 && premium_share_pct > 60) verdict = "drop_premium";
  else if (v.duplicate_pct >= 30) verdict = "cache_geocode";
  else verdict = "maps_healthy";
  const copy = {
    drop_premium: {
      money_note: "maps: premium endpoints take most of the bill at the multiplier - agents are paying premium rates for lookups that have free-tier answers",
      action: "route agent queries to base geocoding first and reserve premium places data for the queries that truly need it",
    },
    cache_geocode: {
      money_note: "maps: three in ten calls are duplicates of addresses already resolved - every repeat is money for the same answer",
      action: "cache geocode results by address hash; address strings barely change, so a month of cache cuts most repeat calls",
    },
    maps_healthy: {
      money_note: "maps: cost per call is healthy and duplicates are under control",
      action: "no action needed; re-check when call volume doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.calls_per_month} calls (${premium_share_pct.toFixed(0)}% premium share, ${wasted_usd.toFixed(2)} lost to duplicates)`;
  return {
    base_cost_usd,
    premium_cost_usd,
    wasted_usd,
    total_monthly_usd,
    premium_share_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const mapsCostTool = {
  slug: "x402-agent-maps-cost",
  path: "/api/x402/x402-agent-maps-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Maps Cost",
  tags: ["agent-tools", "data", "cost"],
  description:
    "x402-agent-maps-cost: what does geocoding and places data cost the agent? Base calls plus premium-endpoint share at the multiplier with duplicate-call waste, returning drop_premium / cache_geocode / maps_healthy. Params: calls_per_month=, price_per_call_usd= (required), premium_pct=, premium_multiplier=, duplicate_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    calls_per_month: { description: "maps API calls per month, required" },
    price_per_call_usd: { description: "base price per call, required" },
    premium_pct: { description: "percent of calls on premium endpoints 0-100, default 0" },
    premium_multiplier: { description: "price multiplier for premium calls, default 5" },
    duplicate_pct: { description: "percent duplicate calls 0-100, default 30" },
  },
  required: ["calls_per_month", "price_per_call_usd"],
  exampleQuery: {
    calls_per_month: "50000",
    price_per_call_usd: "0.005",
    premium_pct: "0",
    premium_multiplier: "5",
    duplicate_pct: "30",
  },
  outputSchema: { type: "object", properties: { base_cost_usd: { type: "number" }, premium_cost_usd: { type: "number" }, wasted_usd: { type: "number" }, total_monthly_usd: { type: "number" }, premium_share_pct: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    base_cost_usd: 250,
    premium_cost_usd: 0,
    wasted_usd: 75,
    total_monthly_usd: 325,
    premium_share_pct: 0,
    verdict: "cache_geocode",
    money_note: "maps: three in ten calls are duplicates of addresses already resolved - every repeat is money for the same answer",
    headline: "cache_geocode: 325.00 USD/month across 50000 calls (0% premium share, 75.00 lost to duplicates)",
    action: "cache geocode results by address hash; address strings barely change, so a month of cache cuts most repeat calls",
  },
  validate(q) {
    const calls_per_month = Number(q?.calls_per_month);
    if (!Number.isFinite(calls_per_month) || calls_per_month < 1) return { ok: false, error: "CALLS_PER_MONTH_INVALID (number >= 1)" };
    const price_per_call_usd = Number(q.price_per_call_usd);
    if (!Number.isFinite(price_per_call_usd) || price_per_call_usd <= 0) return { ok: false, error: "PRICE_PER_CALL_USD_INVALID (positive number)" };
    const premium_pct = q.premium_pct !== undefined && q.premium_pct !== "" ? Number(q.premium_pct) : 0;
    if (!Number.isFinite(premium_pct) || premium_pct < 0 || premium_pct > 100) return { ok: false, error: "PREMIUM_PCT_INVALID (number 0-100)" };
    const premium_multiplier = q.premium_multiplier !== undefined && q.premium_multiplier !== "" ? Number(q.premium_multiplier) : 5;
    if (!Number.isFinite(premium_multiplier) || premium_multiplier < 1) return { ok: false, error: "PREMIUM_MULTIPLIER_INVALID (number >= 1)" };
    const duplicate_pct = q.duplicate_pct !== undefined && q.duplicate_pct !== "" ? Number(q.duplicate_pct) : 30;
    if (!Number.isFinite(duplicate_pct) || duplicate_pct < 0 || duplicate_pct > 100) return { ok: false, error: "DUPLICATE_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { calls_per_month, price_per_call_usd, premium_pct, premium_multiplier, duplicate_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return mapsCost(w.value);
  },
};

export default mapsCostTool;
