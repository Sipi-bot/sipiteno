// x402-catalog-stats: one-call market snapshot of the live nohumans catalog.
// Uses the index count for the true total and the first page (up to 200) for
// paid/unverified splits, median price, top categories and biggest sellers.
// Charged $0.005 when the snapshot resolves; failures cost nothing.

const CATALOG = "https://nohumans.directory/v1/listings";
const STATS_CACHE = { at: 0, data: null };
const CACHE_TTL_MS = 15 * 60 * 1000;

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim());
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

function hostOf(u) {
  try { return new URL(u).hostname; } catch { return ""; }
}

export const catalogStatsTool = {
  slug: "x402-catalog-stats",
  path: "/api/x402/x402-catalog-stats",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Catalog Stats",
  tags: ["x402", "market", "stats", "catalog", "agents"],
  description:
    "x402 catalog stats: How big is the x402 tool market right now? One call returns the live nohumans catalog snapshot: total listings (from the index count), verified vs unverified split, paid-share and median price, top categories, and the biggest sellers. Use it for market sizing, seller research, or a health check before launching a tool. Charged when the snapshot resolves. $0.005 USDC on Base. Preview at /api/x402/x402-catalog-stats-preview.",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: {
    type: "object",
    properties: { total: { type: "number" }, median_price: { type: "number" }, verdict: { type: "string" }, "page_sample": { "type": "number" }, "verified": { "type": "number" }, "paid_share_pct": { "type": "number" }, "top_categories": { "type": "object" }, "biggest_sellers": { "type": "array" } },
    required: ["total", "median_price", "verdict"],
  },
  outputExample: {
      "total": 200,
      "page_sample": 200,
      "verified": 186,
      "paid_share_pct": 100,
      "median_price": 0.02,
      "top_categories": {
        "data.stocks": 47,
        "data.crypto": 43,
        "data.macro": 19,
        "data.fx": 12,
        "infra.inference": 10,
        "data.derivatives": 8,
        "data.intelligence": 7,
        "data.energy": 6
      },
      "biggest_sellers": [
        {
          "host": "api.usenami.io",
          "listings": 7
        },
        {
          "host": "api.bitrefill.com",
          "listings": 6
        },
        {
          "host": "api.auor.io",
          "listings": 5
        },
        {
          "host": "api.lastlookdata.com",
          "listings": 4
        },
        {
          "host": "herramientas-cobrables.consultoressasic.chatgpt.site",
          "listings": 3
        }
      ],
      "verdict": "200 live listings (page sample 200); verified 186; paid 100%; median price 0.02 USDC; biggest seller runs 7 tools"
    },
  validate() { return { ok: true, value: {} }; },
  async run(_v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    if (STATS_CACHE.data && Date.now() - STATS_CACHE.at < CACHE_TTL_MS) return { ok: true, result: STATS_CACHE.data };
    let d;
    try {
      const res = await _f(CATALOG + "?limit=1000", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      d = await res.json();
    } catch (e) {
      return { ok: false, status: 502, error: "catalog_unreachable", note: "no payment was taken", detail: String((e && e.message) || e).slice(0, 160) };
    }
    const items = Array.isArray(d && d.results) ? d.results : [];
    const total = Number(d && d.count) || items.length;
    const prices = items.map((i) => num(i.price_amount)).filter((p) => p != null && p > 0).sort((a, b) => a - b);
    const median = prices.length ? prices[Math.floor(prices.length / 2)] : 0;
    const verified = items.filter((i) => String(i.status || "") === "verified").length;
    const cats = {};
    const sellers = {};
    for (const i of items) {
      const c = String(i.category || "").trim().toLowerCase();
      if (c) cats[c] = (cats[c] || 0) + 1;
      const h = hostOf(String(i.endpoint_url || ""));
      if (h) sellers[h] = (sellers[h] || 0) + 1;
    }
    const topCats = Object.fromEntries(Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 8));
    const bigSellers = Object.entries(sellers).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([host, listings]) => ({ host, listings }));
    const paidShare = items.length ? Math.round((prices.length / items.length) * 100) : 0;
    const verdict = total + " live listings (page sample " + items.length + "); verified " + verified + "; paid " + paidShare + "%; median price " + median + " USDC; biggest seller runs " + (bigSellers[0] ? bigSellers[0].listings : 0) + " tools";
    const result = { total, page_sample: items.length, verified, paid_share_pct: paidShare, median_price: median, top_categories: topCats, biggest_sellers: bigSellers, verdict };
    STATS_CACHE.data = result;
    STATS_CACHE.at = Date.now();
    return { ok: true, result };
  },
};
