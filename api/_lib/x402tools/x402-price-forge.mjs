// x402-price-forge: price your x402 tool. Input: variable cost per call (USD)
// and a target margin; output: suggested price, break-even, and how that price
// sits vs the live nohumans catalog market (median/percentile/verdict).
// Keyless; reuses the nohumans public API (cached). Charged $0.005 on success;
// bad inputs cost nothing.

const CATALOG = "https://nohumans.directory/v1/listings?limit=1000";
let cache = { at: 0, stats: null };
export function _setCache(next) { cache = next ? { at: next.at, stats: next.stats } : { at: 0, stats: null }; }

function percentileOf(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * (sorted.length - 1)));
  return Math.round(sorted[idx] * 1e6) / 1e6;
}

function num(a, lo, hi) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim().replace(/^\$/, ""));
    if (!Number.isFinite(v) || v < lo || v > hi) return null;
    return v;
  } catch { return null; }
}

export const priceForgeTool = {
  slug: "x402-price-forge",
  path: "/api/x402/x402-price-forge",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Price Forge",
  tags: ["x402", "pricing", "margin", "monetization", "agents", "economics"],
  description:
    "x402 price forge: How should I price my x402 tool? Send your variable cost per call in USDC plus an optional target margin and category hint, and get a suggested pay-per-call price: margin math, break-even calls, and how that price sits against the live nohumans catalog market - median, percentile, and a plain verdict. Charged when the recommendation resolves. $0.005 USDC on Base. Free preview at /api/x402/x402-price-forge-preview.",
  params: {
    cost: { description: "Variable cost per call in USDC, e.g. 0.001" },
    margin: { description: "Target margin 0..0.9, default 0.7" },
    category: { description: "Optional category hint (payments, finance, data, security, email)" },
  },
  required: ["cost"],
  exampleQuery: { cost: "0.001", margin: "0.7", category: "crypto data" },
  outputSchema: {
    type: "object",
    properties: { suggested_price: { type: "number" }, market_median: { type: "number" }, verdict: { type: "string" }, "cost": { "type": "number" }, "margin": { "type": "number" }, "break_even_calls": { "type": "number" }, "category": { "type": "string" }, "market_percentile": { "type": "number" }, "source": { "type": "string" } },
    required: ["suggested_price", "market_median", "verdict"],
  },
  outputExample: {
      "cost": 0.001,
      "margin": 0.7,
      "suggested_price": 0.003333,
      "break_even_calls": 300,
      "category": "data.crypto",
      "market_median": 0.01,
      "market_percentile": 16,
      "verdict": "price it at 0.003333: covers cost with 70% margin, sits in the 16th percentile of data.crypto tools, you can ratchet up toward the market median 0.01",
      "source": "nohumans.directory public catalog (keyless, cached 15 min)"
    },
  validate(q) {
    const cost = num(q?.cost, 0.000001, 1000);
    if (cost == null) return { ok: false, error: "invalid_cost", hint: "cost per call in USDC, e.g. 0.001" };
    const margin = num(q?.margin, 0, 0.9) ?? 0.7;
    return { ok: true, value: { cost, margin, category: String(q?.category || "").slice(0, 300).toLowerCase() } };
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
        const p = num(it.price_amount, 0.000001, 1000);
        if (p == null) continue;
        const cat = String(it.category || "other").toLowerCase().slice(0, 24);
        if (!byCat.has(cat)) byCat.set(cat, []);
        byCat.get(cat).push(p);
      }
      const all = [...byCat.values()].flat().sort((a, b) => a - b);
      stats = { all, byCat: [...byCat.entries()].map(([k, arr]) => ({ cat: k, sorted: arr.sort((a, b) => a - b) })) };
      cache = { at: now, stats };
    }
    const kw = v.category.split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    let best = null, bestScore = 0;
    for (const entry of stats.byCat) {
      let score = 0;
      for (const w of kw) if (entry.cat.includes(w) || w.includes(entry.cat)) score += w.length;
      if (!best || score > bestScore) { best = entry; bestScore = score; }
    }
    const pool = best && bestScore > 0 ? best : { cat: "all", sorted: stats.all };
    const suggested = Math.round((v.cost / (1 - v.margin)) * 1e6) / 1e6;
    const below = pool.sorted.filter((p) => p < suggested).length;
    const pct = pool.sorted.length ? Math.round((below / pool.sorted.length) * 100) : 50;
    const median = percentileOf(pool.sorted, 50);
    const ratchet = median != null && median >= suggested
      ? " you can ratchet up toward the market median " + median
      : " above the market median " + median + " - expect slower adoption, drop price if no sales in a week";
    const verdict = "price it at " + suggested + ": covers cost with " + Math.round(v.margin * 100) + "% margin, sits in the " + pct
      + "th percentile of " + pool.cat + " tools," + ratchet;
    return {
      ok: true,
      result: {
        cost: v.cost,
        margin: v.margin,
        suggested_price: suggested,
        break_even_calls: Math.max(1, Math.round(1 / suggested)),
        category: pool.cat,
        market_median: median,
        market_percentile: pct,
        verdict,
        source: "nohumans.directory public catalog (keyless, cached 15 min)",
      },
    };
  },
};
