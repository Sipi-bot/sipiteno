// x402-tool-finder: shopping assistant for agents buying x402 tools. Search
// the live nohumans catalog by keywords, keep paid listings, sort by price,
// and return the cheapest matches with a cheapest/median verdict so an agent
// does not buy the first overpriced match it sees.
// Charged $0.005 when the search resolves; a bad query costs nothing.

const CATALOG = "https://nohumans.directory/v1/listings";
const CAT_CACHE = { byHost: {} };

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim());
    if (!Number.isFinite(v) || v < 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const toolFinderTool = {
  slug: "x402-tool-finder",
  path: "/api/x402/x402-tool-finder",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Tool Finder",
  tags: ["x402", "search", "cheapest", "discovery", "shopping", "agents"],
  description:
    "x402 tool finder: What is the cheapest tool that does this? Send keywords and I search the live nohumans x402 catalog, keep the paid listings, sort by price, and return up to 5 matches: price, endpoint, category, probe-verified status, plus a market verdict: cheapest match / median / pricier, and how many listings matched. Use it before buying any x402 tool, or to scout what already exists. Charged when the search resolves. $0.005 USDC on Base. Free preview at /api/x402/x402-tool-finder-preview.",
  params: {
    q: { description: "Keywords, e.g. weather, price, wallet balance" },
    max_price: { description: "Optional max price in USDC" },
  },
  required: ["q"],
  exampleQuery: { q: "weather" },
  outputSchema: {
    type: "object",
    properties: { matched: { type: "number" }, cheapest: { type: "number" }, verdict: { type: "string" }, "q": { "type": "string" }, "median": { "type": "number" }, "results": { "type": "array" } },
    required: ["matched", "cheapest", "verdict"],
  },
  outputExample: {
      "q": "weather",
      "matched": 47,
      "cheapest": 0.001,
      "median": 0.003,
      "results": [
        {
          "name": "Web-Production-18A32 — Current Weather",
          "endpoint": "https://web-production-18a32.up.railway.app/current-weather",
          "price": 0.001,
          "category": "data.weather",
          "verified": true
        },
        {
          "name": "weather.cyberwarex.com/current",
          "endpoint": "https://weather.cyberwarex.com/current",
          "price": 0.001,
          "category": "data.weather",
          "verified": true
        },
        {
          "name": "x402.tbs-digital.com/weather/now",
          "endpoint": "https://x402.tbs-digital.com/weather/now",
          "price": 0.001,
          "category": "data.weather",
          "verified": true
        },
        {
          "name": "x402.tbs-digital.com/weather/current",
          "endpoint": "https://x402.tbs-digital.com/weather/current",
          "price": 0.001,
          "category": "data.weather",
          "verified": true
        },
        {
          "name": "xx402.vercel.app/weather",
          "endpoint": "https://xx402.vercel.app/weather",
          "price": 0.001,
          "category": "data.weather",
          "verified": true
        }
      ],
      "verdict": "47 paid matches; cheapest 0.001 USDC, median 0.003, best pick listed first"
    },
  validate(q) {
    const query = String(q?.q || "").trim().slice(0, 120);
    if (query.length < 2) return { ok: false, error: "invalid_query", hint: "keywords like weather or wallet balance" };
    const mp = q?.max_price != null && q?.max_price !== "" ? num(q.max_price) : null;
    if (q?.max_price != null && q?.max_price !== "" && mp == null)
      return { ok: false, error: "invalid_max_price", hint: "a USDC number like 0.01" };
    return { ok: true, value: { q: query, max_price: mp } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const url = CATALOG + "?q=" + encodeURIComponent(v.q) + "&limit=100";
    let data;
    try {
      const res = await _f(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      data = await res.json();
    } catch (e) {
      return { ok: false, status: 502, error: "catalog_unreachable", note: "no payment was taken", detail: String((e && e.message) || e).slice(0, 160) };
    }
    const items = Array.isArray(data && data.results) ? data.results : [];
    const paid = items
      .map((i) => ({
        name: String(i.name || "").slice(0, 120),
        endpoint: String(i.endpoint_url || ""),
        price: num(i.price_amount),
        category: String(i.category || "").slice(0, 60),
        verified: String(i.status || "") === "verified",
      }))
      .filter((x) => x.price != null && x.price > 0 && x.endpoint)
      .sort((a, b) => a.price - b.price);
    const results = (v.max_price != null ? paid.filter((x) => x.price <= v.max_price) : paid).slice(0, 5);
    const prices = paid.map((x) => x.price);
    const cheapest = prices.length ? Math.min(...prices) : 0;
    const median = prices.length ? prices.sort((a, b) => a - b)[Math.floor(prices.length / 2)] : 0;
    const verdict = prices.length
      ? paid.length + " paid matches; cheapest " + cheapest + " USDC, median " + median + (v.max_price != null ? "; filtered by max_price " + v.max_price : "") + (results.length ? ", best pick listed first" : "; none under your max_price")
      : "no paid matches for these keywords in the live catalog - market gap or wrong keywords";
    return { ok: true, result: { q: v.q, matched: paid.length, cheapest, median, results, verdict } };
  },
};
