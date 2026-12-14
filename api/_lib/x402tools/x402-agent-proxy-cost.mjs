// x402-agent-proxy-cost: residential-proxy bandwidth bill analog for agentic
// economy - what does one effective GB of scraping bandwidth cost? GB x price
// with cache savings and banned-exit waste, returning rotate_targets /
// enable_cache / proxy_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function proxyCost(v) {
  const total_monthly_usd = round2(v.gb_per_month * v.price_per_gb_usd);
  const cache_savings_usd = round2(total_monthly_usd * (v.cache_hit_pct / 100));
  const banned_waste_usd = round2(total_monthly_usd * (v.banned_pct / 100));
  const effective_monthly_usd = round2(total_monthly_usd - cache_savings_usd);
  const effective_per_gb_usd = round2(effective_monthly_usd / v.gb_per_month);
  let verdict;
  if (v.banned_pct >= 20) verdict = "rotate_targets";
  else if (v.cache_hit_pct >= 30) verdict = "enable_cache";
  else verdict = "proxy_healthy";
  const copy = {
    rotate_targets: {
      money_note: "proxy: a fifth or more of bandwidth dies on blocks and bans - paid exits burn on targets that will never answer",
      action: "score targets by success rate and drop the bottom quartile before buying more bandwidth",
    },
    enable_cache: {
      money_note: "proxy: nearly a third of bandwidth re-fetches the same pages - a local cache cuts the bill",
      action: "cache responses with a 24h TTL and route only cold fetches through residential exits",
    },
    proxy_healthy: {
      money_note: "proxy: cache share and ban rate are in a sane band",
      action: "no action needed; re-check when the crawl mix changes",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.gb_per_month} GB (${cache_savings_usd.toFixed(2)} recoverable via caching, ${banned_waste_usd.toFixed(2)} burned on banned exits)`;
  return {
    total_monthly_usd,
    cache_savings_usd,
    banned_waste_usd,
    effective_monthly_usd,
    effective_per_gb_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const proxyCostTool = {
  slug: "x402-agent-proxy-cost",
  path: "/api/x402/x402-agent-proxy-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Proxy Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-proxy-cost: what does one effective GB of residential proxy bandwidth cost? GB x price with cache savings and banned-exit waste, returning rotate_targets / enable_cache / proxy_healthy. Params: gb_per_month= (required), price_per_gb_usd=, cache_hit_pct=, banned_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    gb_per_month: { description: "proxy gigabytes per month, required" },
    price_per_gb_usd: { description: "price per GB, default 4.5" },
    cache_hit_pct: { description: "percent served from cache 0-100, default 30" },
    banned_pct: { description: "percent burned on blocks and bans 0-100, default 15" },
  },
  required: ["gb_per_month"],
  exampleQuery: { gb_per_month: "200", price_per_gb_usd: "4.5", cache_hit_pct: "30", banned_pct: "15" },
  outputSchema: { type: "object", properties: { total_monthly_usd: { type: "number" }, cache_savings_usd: { type: "number" }, banned_waste_usd: { type: "number" }, effective_monthly_usd: { type: "number" }, effective_per_gb_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "effective_per_gb_usd"] },
  outputExample: {
    total_monthly_usd: 900,
    cache_savings_usd: 270,
    banned_waste_usd: 135,
    effective_monthly_usd: 630,
    effective_per_gb_usd: 3.15,
    verdict: "enable_cache",
    money_note: "proxy: nearly a third of bandwidth re-fetches the same pages - a local cache cuts the bill",
    headline: "enable_cache: 900.00 USD/month for 200 GB (270.00 recoverable via caching, 135.00 burned on banned exits)",
    action: "cache responses with a 24h TTL and route only cold fetches through residential exits",
  },
  validate(q) {
    const gb_per_month = Number(q?.gb_per_month);
    if (!Number.isInteger(gb_per_month) || gb_per_month < 1) return { ok: false, error: "GB_PER_MONTH_INVALID (integer >= 1)" };
    const price_per_gb_usd = q.price_per_gb_usd !== undefined && q.price_per_gb_usd !== "" ? Number(q.price_per_gb_usd) : 4.5;
    if (!Number.isFinite(price_per_gb_usd) || price_per_gb_usd <= 0) return { ok: false, error: "PRICE_PER_GB_USD_INVALID (positive number)" };
    const cache_hit_pct = q.cache_hit_pct !== undefined && q.cache_hit_pct !== "" ? Number(q.cache_hit_pct) : 30;
    if (!Number.isFinite(cache_hit_pct) || cache_hit_pct < 0 || cache_hit_pct > 100) return { ok: false, error: "CACHE_HIT_PCT_INVALID (number 0-100)" };
    const banned_pct = q.banned_pct !== undefined && q.banned_pct !== "" ? Number(q.banned_pct) : 15;
    if (!Number.isFinite(banned_pct) || banned_pct < 0 || banned_pct > 100) return { ok: false, error: "BANNED_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { gb_per_month, price_per_gb_usd, cache_hit_pct, banned_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return proxyCost(w.value);
  },
};

export default proxyCostTool;
