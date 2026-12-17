// Polymarket Odds: per-call prediction-market odds from Polymarket, keyless Gamma API.
// Charged only when at least one active market resolved for the query.

const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/json" };

function parseMarket(m) {
  let outcomes = [];
  let prices = [];
  try { outcomes = typeof m.outcomes === "string" ? JSON.parse(m.outcomes) : m.outcomes || []; } catch { outcomes = []; }
  try { prices = typeof m.outcomePrices === "string" ? JSON.parse(m.outcomePrices) : m.outcomePrices || []; } catch { prices = []; }
  return {
    question: m.question || null,
    outcomes: outcomes.slice(0, 6),
    prices: prices.slice(0, 6).map((p) => (typeof p === "string" ? parseFloat(p) : p)).map((p) => (isFinite(p) ? Math.round(p * 10000) / 10000 : null)),
    yes_price: isFinite(parseFloat(prices[0])) ? Math.round(parseFloat(prices[0]) * 10000) / 10000 : null,
    volume: typeof m.volume === "string" ? parseFloat(m.volume) : m.volume ?? null,
    end_date: m.endDate || null,
    active: m.active === true && m.closed === false,
  };
}

export const polymarketOddsTool = {
  slug: "polymarket-odds",
  path: "/api/x402/polymarket-odds",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Polymarket Odds",
  tags: ["polymarket", "prediction-market", "odds", "crypto", "trading", "agents", "betting"],
  description:
    "Per-call prediction-market odds from Polymarket for one search term: matching active markets with their outcomes and current prices (Yes/No implied probabilities), volumes and end dates, straight from the keyless Gamma API. Charged only when at least one active market resolves. $0.005 USDC on Base.",
  params: {
    q: { description: "Search term, e.g. bitcoin, fed rates, ethereum" },
  },
  required: ["q"],
  exampleQuery: { q: "bitcoin" },
  outputSchema: {
    type: "object",
    properties: { query: { type: "string" }, markets: { type: "array" }, "count": { "type": "number" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["markets"],
  },
  outputExample: {
      "query": "bitcoin",
      "count": 10,
      "markets": [
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $95,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0055,
            0.9945
          ],
          "yes_price": 0.0055,
          "volume": 2286056.766827,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $200,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.002,
            0.998
          ],
          "yes_price": 0.002,
          "volume": 2344789.149961,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $190,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.002,
            0.998
          ],
          "yes_price": 0.002,
          "volume": 972608.8421519998,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $180,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0025,
            0.9975
          ],
          "yes_price": 0.0025,
          "volume": 732024.9598259999,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $170,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0025,
            0.9975
          ],
          "yes_price": 0.0025,
          "volume": 589493.4643099998,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $160,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0015,
            0.9985
          ],
          "yes_price": 0.0015,
          "volume": 916681.8917619998,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $150,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0015,
            0.9985
          ],
          "yes_price": 0.0015,
          "volume": 1486655.1924120001,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $140,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0015,
            0.9985
          ],
          "yes_price": 0.0015,
          "volume": 1671050.149857,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $130,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0025,
            0.9975
          ],
          "yes_price": 0.0025,
          "volume": 2627129.339139,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        },
        {
          "event": "What price will Bitcoin hit in 2026?",
          "question": "Will Bitcoin reach $120,000 by December 31, 2026?",
          "outcomes": [
            "Yes",
            "No"
          ],
          "prices": [
            0.0015,
            0.9985
          ],
          "yes_price": 0.0015,
          "volume": 2876601.0836770004,
          "end_date": "2027-01-01T05:00:00Z",
          "active": true
        }
      ],
      "source": "Polymarket Gamma public API",
      "note": "prices are implied probabilities in [0,1]; yes_price is the first outcome. Charged only when at least one active market resolved."
    },
  validate(q) {
    const term = String(q.q ?? "").trim();
    if (!term || term.length > 120) return { ok: false, error: "invalid_query", hint: "search term like bitcoin or fed rates" };
    return { ok: true, value: { q: term } };
  },
  async run({ q }, { fetch: fetchImpl }) {
    const emptyResult = () => ({ query: q, count: 0, markets: [], source: "Polymarket Gamma public API", note: "upstream unavailable at check time; no payment was taken" });
    let res;
    try {
      res = await fetchImpl(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(15000), headers: UA });
    } catch (e) {
      // never throw: upstream unreachable (DNS, TLS, timeout) -> structured free verdict with a valid result body
      return { ok: false, status: 503, error: "upstream_unreachable", note: "no payment was taken", hint: "Polymarket API unreachable right now; retry shortly", upstream: String((e && e.message) || e).slice(0, 120), result: emptyResult() };
    }
    if (!res.ok) return { ok: false, status: 502, error: `gamma_${res.status}`, note: "no payment was taken", hint: res.status === 429 ? "Polymarket rate limit; retry in a minute" : "Polymarket returned an error; retry shortly", result: emptyResult() };
    let d;
    try {
      d = await res.json();
    } catch (e) {
      return { ok: false, status: 502, error: "gamma_bad_json", note: "no payment was taken", hint: "Polymarket returned a malformed response; retry shortly", result: emptyResult() };
    }
    const events = d?.events || [];
    const markets = [];
    for (const ev of events) {
      for (const m of ev.markets || []) {
        const p = parseMarket(m);
        if (p.active) markets.push({ event: ev.title || null, ...p });
        if (markets.length >= 10) break;
      }
      if (markets.length >= 10) break;
    }
    if (markets.length === 0) {
      return { ok: false, status: 404, error: "no_active_markets", note: "no payment was taken", hint: "try a broader term" };
    }
    return {
      ok: true,
      result: {
        query: q,
        count: markets.length,
        markets,
        source: "Polymarket Gamma public API",
        note: "prices are implied probabilities in [0,1]; yes_price is the first outcome. Charged only when at least one active market resolved.",
      },
    };
  },
};
