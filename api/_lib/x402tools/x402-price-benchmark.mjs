// x402-price-benchmark: where does your x402 per-call price sit vs the market?
// Benchmarks a seller's USDC price against the sipiteno catalog price
// distribution (median, quartiles, most common price, optional tag median)
// served from sipiteno.com/data/price-benchmarks.json, and returns a concrete
// pricing suggestion. Our own catalog distribution is a defensible data asset
// nobody else offers. Data JSON is cached 30 min. Charged $0.003 when the
// benchmark resolves; if the benchmark data is unreachable, no payment is taken.

const DATA_URL = "https://sipiteno.com/data/price-benchmarks.json";
const CACHE_MS = 30 * 60 * 1000;
let cache = { at: 0, data: null };

// Test hook: drop the module cache so the cache test starts cold.
export function _resetBenchmarkCache() {
  cache = { at: 0, data: null };
}

function round1(x) {
  return Math.round(x * 10) / 10;
}

function pctVs(price, median) {
  if (!(median > 0)) return null;
  return round1(((price - median) / median) * 100);
}

export const priceBenchmarkTool = {
  slug: "x402-price-benchmark",
  fullPreview: true,
  path: "/api/x402/x402-price-benchmark",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno x402 Price Benchmark",
  tags: ["x402", "pricing", "benchmark", "sellers", "catalog"],
  description:
    "x402-price-benchmark: see where your per-call price sits against the live x402 seller market before you list. We compare your price against the sipiteno catalog distribution (median, quartiles, most common price, optional tag median) and return a concrete pricing suggestion. Params: price (required), tag (optional). $0.003 USDC on Base. Free preview at /api/x402/x402-price-benchmark-preview.",
  params: {
    price: { description: "Your price in USD, e.g. 0.003 or 0.005" },
    tag: { description: "Optional catalog tag, case-insensitive. Real tags: Crypto, x402, Apis, Agents, Text, Data, SaaS, Security" },
  },
  required: ["price"],
  exampleQuery: { price: "0.003", tag: "Security" },
  outputSchema: {
    type: "object",
    properties: { price: { type: "number" }, overall: { type: "object" }, position: { type: "string" }, pct_vs_median: { type: "number" }, percentile: { type: ["number", "null"] }, mode_price: { type: "number" }, mode_count: { type: "number" }, tag: { type: ["object", "null"] }, suggestion: { type: "array" }, generated_at: { type: ["string", "null"] } },
    required: ["price", "overall", "position", "pct_vs_median", "mode_price", "mode_count", "tag", "suggestion", "generated_at"],
  },
  outputExample: {
    price: 0.003,
    overall: { median: 0.002, p25: 0.002, p75: 0.005, count: 300 },
    position: "above_median",
    pct_vs_median: 50,
    mode_price: 0.002,
    mode_count: 210,
    tag: { tag: "Security", count: 5, median_price: 0.002, position: "above_median", pct_vs_median: 50 },
    suggestion: [
      "Median listing is $0.002 - you are 50% above; either justify with a differentiator or test $0.002 on a sibling endpoint.",
      "Within the \"Security\" tag the median is $0.002 - you are 50% above your tag peers.",
    ],
    generated_at: "2026-12-15T09:00:00Z",
  },
  validate(q) {
    const raw = q?.price;
    if (raw == null || String(raw).trim() === "") return { ok: false, error: "price_required", hint: "your price in USD, e.g. 0.003" };
    const price = Number(String(raw).trim().replace(/^\$/, ""));
    if (!Number.isFinite(price)) return { ok: false, error: "price_invalid", hint: "price must be a number like 0.003" };
    if (price <= 0 || price > 1000) return { ok: false, error: "price_out_of_range", hint: "price must be > 0 and <= 1000" };
    const out = { price };
    const tag = q?.tag != null ? String(q.tag).trim() : "";
    if (tag) out.tag = tag;
    return { ok: true, value: out };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const now = Date.now();
    let data = cache.data;
    if (!data || now - cache.at > CACHE_MS) {
      let r;
      try {
        r = await _f(DATA_URL, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
      } catch {
        return { ok: false, status: 502, error: "benchmark_data_unavailable", note: "no payment was taken", detail: "benchmark data fetch failed" };
      }
      if (!r.ok) return { ok: false, status: 502, error: "benchmark_data_unavailable", note: "no payment was taken", detail: "benchmark data HTTP " + r.status };
      data = await r.json().catch(() => null);
      if (!data || !data.overall || !(data.overall.median_price > 0)) {
        return { ok: false, status: 502, error: "benchmark_data_unavailable", note: "no payment was taken", detail: "benchmark data unreadable" };
      }
      cache = { at: now, data };
    }

    const o = data.overall;
    const median = o.median_price;
    const position = v.price < median ? "below_median" : v.price > median ? "above_median" : "at_median";
    const pct = pctVs(v.price, median);

    // Most common price bucket (ties: lowest price wins for determinism).
    let modePrice = null;
    let modeCount = -1;
    for (const k of Object.keys(data.by_price || {}).sort((a, b) => Number(a) - Number(b))) {
      const c = Number(data.by_price[k]);
      if (Number.isFinite(c) && c > modeCount) {
        modeCount = c;
        modePrice = Number(k);
      }
    }

    const fmt = (x) => "$" + x;
    let s1;
    if (position === "above_median") {
      s1 = "Median listing is " + fmt(median) + " - you are " + pct + "% above; either justify with a differentiator or test " + fmt(median) + " on a sibling endpoint.";
    } else if (position === "below_median") {
      s1 = "You are " + Math.abs(pct) + "% below the " + fmt(median) + " median - every call burns margin; test a raise toward " + fmt(o.p75 != null ? o.p75 : median) + " on new callers.";
    } else {
      s1 = "You are right at the " + fmt(median) + " median - hold price and compete on trust signals instead of cutting.";
    }
    const suggestion = [s1];

    let tagOut = null;
    const byTag = data.by_tag || {};
    const t = v.tag ? (byTag[v.tag] || byTag[Object.keys(byTag).find((k) => k.toLowerCase() === v.tag.toLowerCase())] || null) : null;
    if (v.tag && t && t.median_price > 0) {
      const tp = pctVs(v.price, t.median_price);
      tagOut = {
        tag: v.tag,
        count: t.count,
        median_price: t.median_price,
        position: v.price < t.median_price ? "below_median" : v.price > t.median_price ? "above_median" : "at_median",
        pct_vs_median: tp,
      };
      if (tagOut.position !== position) {
        suggestion.push("Within the \"" + v.tag + "\" tag the median is " + fmt(t.median_price) + " - you are " + tagOut.position.replace(/_/g, " ") + " your tag peers (" + (tp > 0 ? "+" : "") + tp + "%).");
      } else {
        suggestion.push("Within the \"" + v.tag + "\" tag the median is " + fmt(t.median_price) + " - you are right at your tag peers.");
      }
    } else if (v.tag && !t) {
      tagOut = null;
      suggestion.push("No listings carry the \"" + v.tag + "\" tag yet - you would be first; the overall market stats above apply.");
    }

    // Percentile rank from the by_price bucket counts (share of catalog
    // listings priced at or below the caller's price), o11 review 23 Dec.
    let percentile = null;
    try {
      const buckets = data.by_price || {};
      let total = 0, cum = 0;
      for (const k of Object.keys(buckets)) {
        const c = Number(buckets[k]);
        if (!Number.isFinite(c)) continue;
        total += c;
        if (Number(k) <= v.price) cum += c;
      }
      if (total > 0) percentile = Math.round((100 * cum) / total);
    } catch {}

    return {
      ok: true,
      result: {
        price: v.price,
        overall: { median, p25: o.p25, p75: o.p75, count: o.count },
        position,
        pct_vs_median: pct,
        percentile,
        mode_price: modePrice,
        mode_count: modeCount,
        tag: tagOut,
        suggestion: suggestion.slice(0, 2),
        generated_at: data.generated_at != null ? data.generated_at : null,
      },
    };
  },
};
