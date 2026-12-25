// x402-price-bench: "am I overpaying for this tool?" - benchmark a USDC price
// against the live nohumans x402 catalog (keyless public API, 15-min cache).
// Charged $0.005 when the stats resolve; a bad price input or catalog outage is free.

const CATALOG = "https://nohumans.directory/v1/listings?limit=1000";
let cache = { at: 0, stats: null };
export function _setCache(next) { cache = next ? { at: next.at, stats: next.stats } : { at: 0, stats: null }; }

function percentileOf(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * (sorted.length - 1)));
  return Math.round(sorted[idx] * 1e6) / 1e6;
}

function normPrice(a) {
  try {
    if (a == null || a === "") return null;
    const s = String(a).trim().replace(/^\$/, "");
    const v = Number(s);
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const priceBenchTool = {
  slug: "x402-price-bench",
  path: "/api/x402/x402-price-bench",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Price Bench",
  tags: ["x402", "pricing", "market", "benchmark", "agents", "budget"],
  description:
    "Am I overpaying for this tool? Send a USDC price (plus an optional description or category hint) and get the live market picture from the nohumans x402 catalog: median, p25 and p75 in the closest category, how many active listings are cheaper, your percentile, and a plain verdict: under market / at market / above market. Use it before an agent buys a tool or prices its own. Charged when the catalog stats resolve. $0.005 USDC on Base. Free preview at /api/x402/x402-price-bench-preview.",
  params: {
    price: { description: "Price in USDC to benchmark, e.g. 0.01" },
    description: { description: "Optional tool description or category hint (payments, finance, data, security, email)" },
  },
  required: ["price"],
  exampleQuery: { price: "0.01", description: "crypto price data" },
  outputSchema: {
    type: "object",
    properties: { percentile: { type: "number" }, category_median: { type: "number" }, verdict: { type: "string" }, "price": { "type": "number" }, "category": { "type": "string" }, "listings_analyzed": { "type": "number" }, "category_p25": { "type": "number" }, "category_p75": { "type": "number" }, "cheaper_count": { "type": "number" }, "source": { "type": "string" } },
    required: ["percentile", "category_median", "verdict"],
  },
  outputExample: {
      "price": 0.01,
      "category": "data.crypto",
      "listings_analyzed": 43,
      "category_median": 0.01,
      "category_p25": 0.01,
      "category_p75": 0.05,
      "cheaper_count": 10,
      "percentile": 23,
      "verdict": "under market: you pay less than 77% of similar tools",
      "source": "nohumans.directory public catalog (keyless, cached 15 min)"
    },
  validate(q) {
    const price = normPrice(q?.price);
    if (price == null) return { ok: false, error: "invalid_price", hint: "price in USDC as a number, e.g. 0.01" };
    return { ok: true, value: { price, description: String(q?.description || "").slice(0, 300).toLowerCase() } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const now = Date.now();
    let stats = cache.stats;
    if (!(stats && now - cache.at < 15 * 60 * 1000)) {
      const d = await _f(CATALOG, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (!d.ok) return { ok: false, status: 502, error: "catalog_unreachable", note: "no payment was taken", detail: "nohumans catalog HTTP " + d.status };
      const j = await d.json();
      const items = j.results || [];
      if (!items.length) return { ok: false, status: 502, error: "catalog_empty", note: "no payment was taken", detail: "no listings returned" };
      const byCat = new Map();
      for (const it of items) {
        const p = normPrice(it.price_amount);
        if (p == null) continue;
        const cat = String(it.category || "other").toLowerCase().slice(0, 24);
        if (!byCat.has(cat)) byCat.set(cat, []);
        byCat.get(cat).push(p);
      }
      const all = [...byCat.values()].flat().sort((a, b) => a - b);
      stats = { all, byCat: [...byCat.entries()].map(([k, arr]) => ({ cat: k, sorted: arr.sort((a, b) => a - b) })) };
      cache = { at: now, stats };
    }
    const kw = v.description.split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    let best = null, bestScore = 0;
    for (const entry of stats.byCat) {
      let score = 0;
      for (const w of kw) if (entry.cat.includes(w) || w.includes(entry.cat)) score += w.length;
      if (!best || score > bestScore) { best = entry; bestScore = score; }
    }
    const pool = best && bestScore > 0 ? best : { cat: "all", sorted: stats.all };
    const below = pool.sorted.filter((p) => p < v.price).length;
    const pct = pool.sorted.length ? Math.round((below / pool.sorted.length) * 100) : 50;
    const verdict = pct <= 25 ? "under market: you pay less than " + (100 - pct) + "% of similar tools"
      : pct <= 75 ? "at market: " + below + " of " + pool.sorted.length + " similar tools are cheaper"
      : "above market: " + pct + "% of similar tools are cheaper";
    return {
      ok: true,
      result: {
        price: v.price,
        category: pool.cat,
        listings_analyzed: pool.sorted.length,
        category_median: percentileOf(pool.sorted, 50),
        category_p25: percentileOf(pool.sorted, 25),
        category_p75: percentileOf(pool.sorted, 75),
        cheaper_count: below,
        percentile: pct,
        verdict,
        source: "nohumans.directory public catalog (keyless, cached 15 min)",
      },
    };
  },
};
