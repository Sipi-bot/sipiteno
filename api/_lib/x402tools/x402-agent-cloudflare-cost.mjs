// x402-agent-cloudflare-cost: CDN/WAF spend analog for agentic economy - how
// much of the bandwidth bill goes to bots that should be blocked? Transfer
// volume x rate with bot waste, returning bot_wall / cache_tune / cdn_healthy
// verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function cloudflareCost(v) {
  const bandwidth_cost_usd = round2(v.bandwidth_gb * v.bandwidth_rate_usd);
  const bot_waste_gb = Math.round(v.bandwidth_gb * (v.bot_pct / 100));
  const bot_waste_usd = round2(bot_waste_gb * v.bandwidth_rate_usd);
  const cache_miss_pct = 100 - v.cache_hit_pct;
  const cache_miss_cost_usd = round2(v.bandwidth_gb * (cache_miss_pct / 100) * v.bandwidth_rate_usd);
  let verdict;
  if (v.bot_pct >= 40) verdict = "bot_wall";
  else if (v.cache_hit_pct < 50) verdict = "cache_tune";
  else verdict = "cdn_healthy";
  const copy = {
    bot_wall: {
      money_note: "cdn: forty percent or more of the bandwidth bill is bots scraping what should never reach origin",
      action: "enable the managed bot-fight rule and challenge unknown user agents before they burn transfer",
    },
    cache_tune: {
      money_note: "cdn: over half the requests miss the cache - origin egress pays for headers you could serve from the edge",
      action: "raise cache TTLs on static assets and strip query strings from the cache key",
    },
    cdn_healthy: {
      money_note: "cdn: bot share and cache efficiency are in a sane band",
      action: "no action needed; re-check when traffic patterns change",
    },
  };
  const headline = `${verdict}: ${bandwidth_cost_usd.toFixed(2)} USD/month on ${v.bandwidth_gb} GB transfer (${bot_waste_gb} GB is bots worth ${bot_waste_usd.toFixed(2)}, cache hit ${v.cache_hit_pct} percent)`;
  return {
    bandwidth_cost_usd,
    bot_waste_gb,
    bot_waste_usd,
    cache_miss_cost_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const cloudflareCostTool = {
  slug: "x402-agent-cloudflare-cost",
  path: "/api/x402/x402-agent-cloudflare-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Cloudflare Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-cloudflare-cost: how much of the bandwidth bill goes to bots that should be blocked? Transfer volume x rate with bot waste and cache efficiency, returning bot_wall / cache_tune / cdn_healthy. Params: bandwidth_gb= (required), bot_pct=, cache_hit_pct=, bandwidth_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    bandwidth_gb: { description: "egress transfer per month in GB, required" },
    bot_pct: { description: "percent of traffic identified as bots 0-100, default 40" },
    cache_hit_pct: { description: "edge cache hit ratio 0-100, default 75" },
    bandwidth_rate_usd: { description: "price per GB egress, default 0.05" },
  },
  required: ["bandwidth_gb"],
  exampleQuery: { bandwidth_gb: "500", bot_pct: "40", cache_hit_pct: "75", bandwidth_rate_usd: "0.05" },
  outputSchema: { type: "object", properties: { bandwidth_cost_usd: { type: "number" }, bot_waste_gb: { type: "number" }, bot_waste_usd: { type: "number" }, cache_miss_cost_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "bandwidth_cost_usd", "bot_waste_usd"] },
  outputExample: {
    bandwidth_cost_usd: 25,
    bot_waste_gb: 200,
    bot_waste_usd: 10,
    cache_miss_cost_usd: 6.25,
    verdict: "bot_wall",
    money_note: "cdn: forty percent or more of the bandwidth bill is bots scraping what should never reach origin",
    headline: "bot_wall: 25.00 USD/month on 500 GB transfer (200 GB is bots worth 10.00, cache hit 75 percent)",
    action: "enable the managed bot-fight rule and challenge unknown user agents before they burn transfer",
  },
  validate(q) {
    const bandwidth_gb = Number(q?.bandwidth_gb);
    if (!Number.isFinite(bandwidth_gb) || bandwidth_gb <= 0) return { ok: false, error: "BANDWIDTH_GB_INVALID (positive number)" };
    const bot_pct = q.bot_pct !== undefined && q.bot_pct !== "" ? Number(q.bot_pct) : 40;
    if (!Number.isFinite(bot_pct) || bot_pct < 0 || bot_pct > 100) return { ok: false, error: "BOT_PCT_INVALID (number 0-100)" };
    const cache_hit_pct = q.cache_hit_pct !== undefined && q.cache_hit_pct !== "" ? Number(q.cache_hit_pct) : 75;
    if (!Number.isFinite(cache_hit_pct) || cache_hit_pct < 0 || cache_hit_pct > 100) return { ok: false, error: "CACHE_HIT_PCT_INVALID (number 0-100)" };
    const bandwidth_rate_usd = q.bandwidth_rate_usd !== undefined && q.bandwidth_rate_usd !== "" ? Number(q.bandwidth_rate_usd) : 0.05;
    if (!Number.isFinite(bandwidth_rate_usd) || bandwidth_rate_usd <= 0) return { ok: false, error: "BANDWIDTH_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { bandwidth_gb, bot_pct, cache_hit_pct, bandwidth_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return cloudflareCost(w.value);
  },
};

export default cloudflareCostTool;
