// x402-buy-advisor: one-call purchase decision for agents. Given task keywords,
// finds paid tool candidates in the live nohumans catalog (cheapest-first, up
// to 3), then scores each candidate's SELLER via the catalog footprint (listings,
// probe-verified count, verdict). Returns a ready pick with evidence.
// Charged $0.005 when the advisory resolves; bad input costs nothing.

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

function hostOf(u) {
  try { return new URL(u).hostname; } catch { return ""; }
}

async function fetchCatalog(q, _f) {
  const res = await _f(CATALOG + "?q=" + encodeURIComponent(q) + "&limit=100", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
  const d = await res.json();
  return Array.isArray(d && d.results) ? d.results : [];
}

async function scoreSeller(host, _f) {
  if (!host) return { listings: 0, verified: 0, verdict: "absent" };
  if (CAT_CACHE.byHost[host] && Date.now() - CAT_CACHE.byHost[host].at < 10 * 60 * 1000) return CAT_CACHE.byHost[host].data;
  let data = { listings: 0, verified: 0, verdict: "absent" };
  try {
    const items = await fetchCatalog(host, _f);
    const ours = items.filter((i) => String(i.endpoint_url || "").includes(host));
    const prices = ours.map((i) => num(i.price_amount)).filter((p) => p != null && p > 0);
    const verified = ours.filter((i) => String(i.status || "") === "verified").length;
    data = {
      listings: ours.length,
      verified,
      avg_price: prices.length ? Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 1e6) / 1e6 : 0,
      verdict: ours.length >= 5 && verified >= 1 ? "established" : ours.length >= 3 ? "active" : ours.length >= 1 ? "new" : "absent",
    };
  } catch { data = { listings: 0, verified: 0, verdict: "unknown" }; }
  CAT_CACHE.byHost[host] = { at: Date.now(), data };
  return data;
}

export const buyAdvisorTool = {
  slug: "x402-buy-advisor",
  path: "/api/x402/x402-buy-advisor",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Buy Advisor",
  tags: ["x402", "buying", "trust", "discovery", "agents", "advisor"],
  description:
    "Which paid x402 tool should my agent actually buy? Send task keywords and I search the live nohumans catalog, take the 3 cheapest paid matches, score each seller's footprint (listings, probe-verified count, established/active/new verdict), and return a ready pick with evidence: endpoint, price, seller trust, plus why. Charged when the advisory resolves. $0.005 USDC on Base. Preview at /api/x402/x402-buy-advisor-preview.",
  params: {
    q: { description: "Task keywords, e.g. weather, wallet balance, invoice" },
  },
  required: ["q"],
  exampleQuery: { q: "weather" },
  outputSchema: {
    type: "object",
    properties: { matched: { type: "number" }, pick: { type: "object" }, verdict: { type: "string" }, "q": { "type": "string" }, "runner_ups": { "type": "array" } },
    required: ["matched", "pick", "verdict"],
  },
  outputExample: {
      "q": "weather",
      "matched": 47,
      "pick": {
        "name": "x402.tbs-digital.com/weather/now",
        "endpoint": "https://x402.tbs-digital.com/weather/now",
        "price": 0.001,
        "category": "data.weather",
        "verified": true,
        "host": "x402.tbs-digital.com",
        "seller": {
          "listings": 13,
          "verified": 13,
          "avg_price": 0.001154,
          "verdict": "established"
        }
      },
      "runner_ups": [
        {
          "name": "Web-Production-18A32 — Current Weather",
          "endpoint": "https://web-production-18a32.up.railway.app/current-weather",
          "price": 0.001,
          "category": "data.weather",
          "verified": true,
          "host": "web-production-18a32.up.railway.app",
          "seller": {
            "listings": 3,
            "verified": 3,
            "avg_price": 0.001,
            "verdict": "active"
          }
        },
        {
          "name": "weather.cyberwarex.com/current",
          "endpoint": "https://weather.cyberwarex.com/current",
          "price": 0.001,
          "category": "data.weather",
          "verified": true,
          "host": "weather.cyberwarex.com",
          "seller": {
            "listings": 2,
            "verified": 2,
            "avg_price": 0.0015,
            "verdict": "new"
          }
        }
      ],
      "verdict": "pick: cheapest 0.001 USDC from an established seller (13/13 probes verified); 2 runner-ups listed"
    },
  validate(q) {
    const query = String(q?.q || "").trim().slice(0, 120);
    if (query.length < 2) return { ok: false, error: "invalid_query", hint: "task keywords like weather" };
    return { ok: true, value: { q: query } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    let items;
    try { items = await fetchCatalog(v.q, _f); }
    catch (e) { return { ok: false, status: 502, error: "catalog_unreachable", note: "no payment was taken", detail: String((e && e.message) || e).slice(0, 160) }; }
    const paid = items
      .map((i) => ({
        name: String(i.name || "").slice(0, 120),
        endpoint: String(i.endpoint_url || ""),
        price: num(i.price_amount),
        category: String(i.category || "").slice(0, 60),
        verified: String(i.status || "") === "verified",
        host: hostOf(String(i.endpoint_url || "")),
      }))
      .filter((x) => x.price != null && x.price > 0 && x.endpoint)
      .sort((a, b) => a.price - b.price);
    if (!paid.length) return { ok: true, result: { q: v.q, matched: 0, pick: null, verdict: "no paid matches for these keywords - nothing to advise" } };
    const candidates = paid.slice(0, 3);
    for (const c of candidates) c.seller = await scoreSeller(c.host, _f);
    const established = candidates.find((c) => c.seller.verdict === "established");
    const pick = established || candidates[0];
    const verdict = "pick: " + (established
      ? "cheapest " + pick.price + " USDC from an established seller (" + pick.seller.verified + "/" + pick.seller.listings + " probes verified)"
      : "cheapest " + pick.price + " USDC; no established seller among top-3, cheapest pick listed") + "; " + (candidates.length - 1) + " runner-ups listed";
    return { ok: true, result: { q: v.q, matched: paid.length, pick, runner_ups: candidates.filter((c) => c !== pick), verdict } };
  },
};
