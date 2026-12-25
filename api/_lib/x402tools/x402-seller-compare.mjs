// x402-seller-compare: head-to-head vendor comparison. Scores two sellers
// from their live nohumans catalog footprints (listings, probe-verified,
// avg price, verdict) and returns a plain winner with reasons.
// Charged $0.005 when the comparison resolves; bad input costs nothing.

const CATALOG = "https://nohumans.directory/v1/listings";
const CMP_CACHE = { byHost: {} };

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim());
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

function cleanDomain(d) {
  return String(d || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

export const sellerCompareTool = {
  slug: "x402-seller-compare",
  path: "/api/x402/x402-seller-compare",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Seller Compare",
  tags: ["x402", "compare", "trust", "vendor", "agents"],
  description:
    "Use when two x402 sellers offer the same thing and your agent must pick one. Two x402 sellers, one budget: who do I buy from? Send two domains and I score both from their live nohumans catalog footprints (listings count, probe-verified count, average price, established/active/new verdict) and return a plain winner with reasons: more tools, more verified probes, cheaper average, or a tie. Charged when the comparison resolves. $0.005 USDC on Base. Preview at /api/x402/x402-seller-compare-preview.",
  params: {
    domain_a: { description: "First seller domain, e.g. seller-a.com" },
    domain_b: { description: "Second seller domain, e.g. seller-b.com" },
  },
  required: ["domain_a", "domain_b"],
  exampleQuery: { domain_a: "sipiteno.com", domain_b: "weather.cyberwarex.com" },
  outputSchema: {
    type: "object",
    properties: { winner: { type: "string" }, reasons: { type: "array" }, verdict: { type: "string" }, "domain_a": { "type": "string" }, "domain_b": { "type": "string" }, "scores": { "type": "object" } },
    required: ["winner", "reasons", "verdict"],
  },
  outputExample: {
      "domain_a": "sipiteno.com",
      "domain_b": "weather.cyberwarex.com",
      "scores": {
        "sipiteno.com": {
          "listings": 50,
          "verified": 50,
          "avg_price": 0.018,
          "verdict": "established"
        },
        "weather.cyberwarex.com": {
          "listings": 2,
          "verified": 2,
          "avg_price": 0.0015,
          "verdict": "new"
        }
      },
      "winner": "sipiteno.com",
      "reasons": [
        "trust verdict: sipiteno.com is established vs weather.cyberwarex.com is new"
      ],
      "verdict": "buy from sipiteno.com: established vs new, 50/2 verified probes"
    },
  validate(q) {
    const a = cleanDomain(q?.domain_a);
    const b = cleanDomain(q?.domain_b);
    const re = /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/;
    if (!re.test(a) || a.length > 200) return { ok: false, error: "invalid_domain_a", hint: "a domain like seller-a.com" };
    if (!re.test(b) || b.length > 200) return { ok: false, error: "invalid_domain_b", hint: "a domain like seller-b.com" };
    return { ok: true, value: { a, b } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const score = async (host) => {
      if (CMP_CACHE.byHost[host] && Date.now() - CMP_CACHE.byHost[host].at < 10 * 60 * 1000) return CMP_CACHE.byHost[host].data;
      let data = { listings: 0, verified: 0, avg_price: 0, verdict: "absent" };
      try {
        const res = await _f(CATALOG + "?q=" + encodeURIComponent(host) + "&limit=100", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        const d = await res.json();
        const items = (Array.isArray(d && d.results) ? d.results : []).filter((i) => String(i.endpoint_url || "").includes(host));
        const prices = items.map((i) => num(i.price_amount)).filter((p) => p != null && p > 0);
        data = {
          listings: items.length,
          verified: items.filter((i) => String(i.status || "") === "verified").length,
          avg_price: prices.length ? Math.round((prices.reduce((x, y) => x + y, 0) / prices.length) * 1e6) / 1e6 : 0,
          verdict: items.length >= 5 && items.filter((i) => String(i.status || "") === "verified").length >= 1 ? "established" : items.length >= 3 ? "active" : items.length >= 1 ? "new" : "absent",
        };
      } catch { data = { listings: 0, verified: 0, avg_price: 0, verdict: "unknown" }; }
      CMP_CACHE.byHost[host] = { at: Date.now(), data };
      return data;
    };
    const sa = await score(v.a);
    const sb = await score(v.b);
    const reasons = [];
    let winner = null;
    if (sa.verdict !== sb.verdict) {
      const order = ["unknown", "absent", "new", "active", "established"];
      winner = (order.indexOf(sa.verdict) > order.indexOf(sb.verdict)) ? v.a : v.b;
      reasons.push("trust verdict: " + v.a + " is " + sa.verdict + " vs " + v.b + " is " + sb.verdict);
    } else if (sa.verified !== sb.verified) {
      winner = sa.verified > sb.verified ? v.a : v.b;
      reasons.push("verified probes: " + sa.verified + " vs " + sb.verified);
    } else if (sa.listings !== sb.listings) {
      winner = sa.listings > sb.listings ? v.a : v.b;
      reasons.push("catalog listings: " + sa.listings + " vs " + sb.listings);
    } else if (sa.avg_price && sb.avg_price && sa.avg_price !== sb.avg_price) {
      winner = sa.avg_price < sb.avg_price ? v.a : v.b;
      reasons.push("average price: " + sa.avg_price + " vs " + sb.avg_price + " USDC");
    } else {
      winner = "tie";
      reasons.push("both sellers show " + sa.listings + " listings and " + sa.verified + " verified probes");
    }
    const verdict = "buy from " + winner + ": " + sa.verdict + " vs " + sb.verdict + ", " + sa.verified + "/" + sb.verified + " verified probes";
    return { ok: true, result: { domain_a: v.a, domain_b: v.b, scores: { [v.a]: sa, [v.b]: sb }, winner, reasons, verdict } };
  },
};
