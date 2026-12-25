// x402-market-pulse: how big is the x402 market and how fast is it growing?
// Samples the live nohumans catalog (paid listings only) and returns: total
// paid listings, new in the last 7 days, category histogram, median and p90
// price. A one-call health check for anyone deciding to build or list here.
// Charged $0.005 when the pulse resolves.

const CATALOG = "https://nohumans.directory/v1/listings";

export const marketPulseTool = {
  slug: "x402-market-pulse",
  path: "/api/x402/x402-market-pulse",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Market Pulse",
  tags: ["x402", "market", "stats", "growth"],
  description:
    "x402 market pulse: How big is the paid x402 market right now? One call samples the live nohumans catalog: total paid listings, how many appeared in the last 7 days (growth), the top 10 categories by count, and the median + p90 price. For builders deciding whether the market is real and where the gaps are. Charged when the pulse resolves. $0.005 USDC on Base. Preview at /api/x402/x402-market-pulse-preview.",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: {
    type: "object",
    properties: { total_sampled: { type: "number" }, new_7d: { type: "number" }, median_price: { type: "number" }, "total_catalog": { "type": "number" }, "sampled": { "type": "number" }, "p90_price": { "type": "number" }, "top_categories": { "type": "array" }, "verdict": { "type": "string" } },
    required: [],
  },
  outputExample: {
      "total_catalog": 10965,
      "sampled": 1597,
      "new_7d": 0,
      "median_price": 0.01,
      "p90_price": 0.08,
      "top_categories": [
        {
          "category": "data.crypto",
          "count": 349
        },
        {
          "category": "data.misc",
          "count": 127
        },
        {
          "category": "data.stocks",
          "count": 115
        },
        {
          "category": "data.social",
          "count": 112
        },
        {
          "category": "data.search",
          "count": 71
        },
        {
          "category": "data.fx",
          "count": 61
        },
        {
          "category": "data.defi",
          "count": 60
        },
        {
          "category": "data.macro",
          "count": 57
        },
        {
          "category": "data.web",
          "count": 57
        },
        {
          "category": "data.intelligence",
          "count": 56
        }
      ],
      "verdict": "market is mature or slowing: only 0 of 1597 sampled listings newer than 7 days (0.0%); median price 0.01, p90 0.08 - differentiate or move on"
    },
  validate(q) { return { ok: true, value: {} }; },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const rows = [];
    let total = null;
    const collect = (j) => {
      if (!j) return 0;
      const list = j.results || [];
      total = j.total != null ? j.total : total;
      let n = 0;
      for (const r of list) {
        if (r.price_amount == null || !(Number(r.price_amount) > 0)) continue;
        rows.push({ price: Number(r.price_amount), category: r.category || "", created: Date.parse(r.created_at || "") || 0 });
        n++;
      }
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
      return { ok: true, result: { total_catalog: total, sampled: 0, new_7d: 0, median_price: null, verdict: "catalog unavailable: could not sample the nohumans catalog - retry shortly" } };
    }
    const now = Date.now();
    const new7d = rows.filter((r) => r.created && now - r.created < 7 * 86400000).length;
    const cats = {};
    for (const r of rows) cats[r.category] = (cats[r.category] || 0) + 1;
    const top = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([category, count]) => ({ category, count }));
    const sorted = rows.map((r) => r.price).sort((a, b) => a - b);
    const median = sorted[Math.floor((sorted.length - 1) / 2)];
    const p90 = sorted[Math.floor(0.9 * (sorted.length - 1) + 0.5)];
    const growth = ((new7d / rows.length) * 100).toFixed(1);
    const verdict = new7d / rows.length >= 0.05
      ? "market is growing: " + new7d + " of " + rows.length + " sampled listings are newer than 7 days (" + growth + "% weekly growth); median price " + median + ", p90 " + p90 + " - room for new entrants"
      : "market is mature or slowing: only " + new7d + " of " + rows.length + " sampled listings newer than 7 days (" + growth + "%); median price " + median + ", p90 " + p90 + " - differentiate or move on";
    return { ok: true, result: { total_catalog: total, sampled: rows.length, new_7d: new7d, median_price: median, p90_price: p90, top_categories: top, verdict } };
  },
};
