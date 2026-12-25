// x402-price-rank: pricing intelligence. Fetches a sample of the live
// nohumans x402 catalog, filters to the same category (or the whole paid
// market), and answers: where does YOUR price rank - percentile, median,
// p90, and a plain verdict (cheap / market / premium). Charged $0.005 when
// the rank resolves.

import { parsePublicUrl } from "./net.mjs";

const CATALOG = "https://nohumans.directory/v1/listings";

function priceOf(entry) {
  const a = (entry && entry.accepts && entry.accepts[0]) || {};
  const raw = a.maxAmountRequired != null ? a.maxAmountRequired : a.amount;
  const n = raw != null ? Number(raw) : null;
  return n != null && Number.isFinite(n) && n > 0 ? n / 1e6 : null;
}

function pct(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * (sorted.length - 1) + 0.5));
  return sorted[idx];
}

export const priceRankTool = {
  slug: "x402-price-rank",
  path: "/api/x402/x402-price-rank",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Price Rank",
  tags: ["x402", "pricing", "market", "seller", "rank"],
  description:
    "Use when you are pricing an x402 tool and want the category median and p90. Is your x402 tool priced to sell? Send a category (or a paid endpoint URL) plus your price and I sample the live nohumans catalog, filter to the same category, and return: median, p90, count of same-category listings, your percentile, and a verdict: cheap, in-market, or premium with how far above median. Charged when the rank resolves. $0.005 USDC on Base. Preview at /api/x402/x402-price-rank-preview.",
  params: {
    category: { description: "Catalog category, e.g. data.defi" },
    endpoint: { description: "Optional: paid endpoint URL - its category and price come from the domain manifest" },
    price: { description: "Optional: your price in USDC (required with category)" },
  },
  required: [],
  exampleQuery: { category: "data.defi", price: "0.01" },
  outputSchema: {
    type: "object",
    properties: { percentile: { type: "number" }, median: { type: "number" }, verdict: { type: "string" }, "category": { "type": "string" }, "endpoint": { "type": ["string", "null"] }, "price": { "type": "number" }, "sample": { "type": "number" }, "p90": { "type": "number" } },
    required: ["percentile", "median", "verdict"],
  },
  outputExample: {
      "category": "data.defi",
      "endpoint": null,
      "price": 0.01,
      "sample": 60,
      "percentile": 40,
      "median": 0.01,
      "p90": 0.05,
      "verdict": "in-market: 0.01 sits at the 40th percentile of 60 same-category listings (median 0.01, p90 0.05)"
    },
  validate(q) {
    let category = String(q?.category || "").trim() || null;
    let price = Number(String(q?.price ?? "").trim());
    let endpoint = null;
    if (q?.endpoint) {
      const p = parsePublicUrl(String(q.endpoint || ""));
      if (!p.ok) return { ok: false, error: "invalid_endpoint", hint: p.error };
      endpoint = p.url.href;
    }
    if (!category && !endpoint) return { ok: false, error: "missing_input", hint: "category or endpoint required" };
    if (!(Number.isFinite(price) && price > 0)) price = null;
    return { ok: true, value: { category, endpoint, price } };
  },
  async run(v, { fetch: fetchImpl = fetch, resolveEndpoint } = {}) {
    const _f = fetchImpl;
    let category = v.category;
    let price = v.price;
    let resolved = null;
    if (v.endpoint) {
      if (resolveEndpoint) {
        try { resolved = await resolveEndpoint(v.endpoint); } catch { resolved = null; }
      } else {
        // best-effort self-resolution: read the manifest
        try {
          const u = new URL(v.endpoint);
          const mres = await _f(u.origin + "/.well-known/x402", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
          if (mres.ok) {
            const mj = await mres.json();
            for (const r of mj.resources || []) {
              if (String(r.url || "").replace(/\/$/, "") === v.endpoint.replace(/\/$/, "")) {
                price = priceOf(r);
                break;
              }
            }
          }
        } catch {}
      }
    }
    if (price == null || !Number.isFinite(price) || price <= 0) {
      return { ok: true, result: { category, endpoint: v.endpoint || null, percentile: null, median: null, verdict: "no price given and no manifest price found - send ?price= to rank a specific amount" } };
    }
    // sample the catalog: first page, then remaining pages in parallel
    const rows = [];
    let pages = 0;
    let total = null;
    const collect = (j) => {
      if (!j) return 0;
      const list = j.results || [];
      total = j.total != null ? j.total : total;
      for (const r of list) {
        if (r.price_amount != null && Number.isFinite(Number(r.price_amount)) && Number(r.price_amount) > 0) rows.push({ price: Number(r.price_amount), category: r.category || "" });
      }
      pages++;
      return list.length;
    };
    const firstRes = await _f(CATALOG + "?limit=200&offset=0", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } }).catch(() => null);
    const first = firstRes && firstRes.ok ? await firstRes.json().catch(() => null) : null;
    const firstLen = collect(first);
    if (firstLen >= 200) {
      const totalPages = Math.min(8, Math.ceil(Number(total || 1600) / 200));
      const rest = await Promise.all(Array.from({ length: totalPages - 1 }, (_, i) =>
        _f(CATALOG + "?limit=200&offset=" + (i + 1) * 200, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } })
          .then((res) => (res.ok ? res.json() : null))
          .catch(() => null)
      ));
      for (const j of rest) collect(j);
    }
    if (!rows.length) {
      return { ok: true, result: { category, price, sample: 0, percentile: null, median: null, verdict: "catalog unavailable: could not sample the nohumans catalog - retry shortly" } };
    }
    let pool = rows;
    if (category) {
      const same = rows.filter((r) => r.category === category);
      pool = same.length >= 10 ? same : rows.filter((r) => r.category && r.category.split(".")[0] === category.split(".")[0]);
    }
    const sorted = pool.map((r) => r.price).sort((a, b) => a - b);
    const median = pct(sorted, 50);
    const p90 = pct(sorted, 90);
    const below = sorted.filter((x) => x < price).length;
    const percentile = Math.round((below / sorted.length) * 100);
    const verdict =
      percentile <= 25 ? "cheap: " + price + " is at the " + percentile + "th percentile of " + sorted.length + " same-category listings (median " + median + ") - you are likely leaving money on the table" :
      percentile >= 85 ? "premium: " + price + " is at the " + percentile + "th percentile of " + sorted.length + " same-category listings (median " + median + ", p90 " + p90 + ") - justify it or buyers skip" :
      "in-market: " + price + " sits at the " + percentile + "th percentile of " + sorted.length + " same-category listings (median " + median + ", p90 " + p90 + ")";
    return { ok: true, result: { category: category || null, endpoint: v.endpoint || null, price, sample: sorted.length, percentile, median, p90, verdict } };
  },
};
