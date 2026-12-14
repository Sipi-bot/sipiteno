// x402-agent-scraper-cost: ScraperAPI/Bright-Data-bill-shock analog for
// agentic economy - what does web scraping cost the agent? Requests x price
// x proxy multiplier with blocked-request waste, returning rotate_residential
// / drop_proxy / scraper_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;
const round4 = (n) => Math.round(n * 10000) / 10000;

function scraperCost(v) {
  const billed_cost_usd = round2(v.requests_per_month * v.price_per_request_usd * v.proxy_multiplier);
  const wasted_usd = round2(v.requests_per_month * (v.block_pct / 100) * v.price_per_request_usd * v.proxy_multiplier);
  const total_monthly_usd = round2(billed_cost_usd + v.platform_monthly_usd);
  const per_success_usd = v.block_pct < 100 ? round4(total_monthly_usd / (v.requests_per_month * (1 - v.block_pct / 100))) : null;
  let verdict;
  if (v.block_pct > 35) verdict = "rotate_residential";
  else if (total_monthly_usd > 800) verdict = "drop_proxy";
  else verdict = "scraper_healthy";
  const copy = {
    rotate_residential: {
      money_note: "scraper: more than a third of requests come back blocked and every block still burns proxy credits",
      action: "rotate exit IPs and honor robots and rate limits so blocked attempts stop eating paid credits",
    },
    drop_proxy: {
      money_note: "scraper: monthly spend passed eight hundred - paid proxies are holding pages a plain fetch would return",
      action: "route public pages to direct fetch and keep paid proxies only for guarded targets",
    },
    scraper_healthy: {
      money_note: "scraper: cost per successful scrape is healthy at this block rate",
      action: "no action needed; re-check when request volume doubles",
    },
  };
  const headline = per_success_usd === null
    ? `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.requests_per_month} requests`
    : `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.requests_per_month} requests (${per_success_usd.toFixed(3)} USD/success, ${wasted_usd.toFixed(2)} lost to blocks)`;
  return {
    billed_cost_usd,
    wasted_usd,
    total_monthly_usd,
    per_success_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const scraperCostTool = {
  slug: "x402-agent-scraper-cost",
  path: "/api/x402/x402-agent-scraper-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Scraper Cost",
  tags: ["agent-tools", "data", "cost"],
  description:
    "x402-agent-scraper-cost: what does web scraping cost the agent? Requests x price x proxy multiplier with blocked-request waste, returning per-success USD and rotate_residential / drop_proxy / scraper_healthy. Params: requests_per_month=, price_per_request_usd= (required), proxy_multiplier=, block_pct=, platform_monthly_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    requests_per_month: { description: "scrape requests per month, required" },
    price_per_request_usd: { description: "price per request at multiplier 1, required" },
    proxy_multiplier: { description: "average credit multiplier, default 2" },
    block_pct: { description: "percent requests blocked 0-100, default 25" },
    platform_monthly_usd: { description: "scraping platform monthly fee, default 99" },
  },
  required: ["requests_per_month", "price_per_request_usd"],
  exampleQuery: {
    requests_per_month: "100000",
    price_per_request_usd: "0.001",
    proxy_multiplier: "2",
    block_pct: "25",
    platform_monthly_usd: "99",
  },
  outputSchema: { type: "object", properties: { billed_cost_usd: { type: "number" }, wasted_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_success_usd: { type: ["number", "null"] }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    billed_cost_usd: 200,
    wasted_usd: 50,
    total_monthly_usd: 299,
    per_success_usd: 0.004,
    verdict: "scraper_healthy",
    money_note: "scraper: cost per successful scrape is healthy at this block rate",
    headline: "scraper_healthy: 299.00 USD/month across 100000 requests (0.004 USD/success, 50.00 lost to blocks)",
    action: "no action needed; re-check when request volume doubles",
  },
  validate(q) {
    const requests_per_month = Number(q?.requests_per_month);
    if (!Number.isFinite(requests_per_month) || requests_per_month < 1) return { ok: false, error: "REQUESTS_PER_MONTH_INVALID (number >= 1)" };
    const price_per_request_usd = Number(q.price_per_request_usd);
    if (!Number.isFinite(price_per_request_usd) || price_per_request_usd <= 0) return { ok: false, error: "PRICE_PER_REQUEST_USD_INVALID (positive number)" };
    const proxy_multiplier = q.proxy_multiplier !== undefined && q.proxy_multiplier !== "" ? Number(q.proxy_multiplier) : 2;
    if (!Number.isFinite(proxy_multiplier) || proxy_multiplier < 1) return { ok: false, error: "PROXY_MULTIPLIER_INVALID (number >= 1)" };
    const block_pct = q.block_pct !== undefined && q.block_pct !== "" ? Number(q.block_pct) : 25;
    if (!Number.isFinite(block_pct) || block_pct < 0 || block_pct >= 100) return { ok: false, error: "BLOCK_PCT_INVALID (number 0-99)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 99;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    return { ok: true, value: { requests_per_month, price_per_request_usd, proxy_multiplier, block_pct, platform_monthly_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return scraperCost(w.value);
  },
};

export default scraperCostTool;
