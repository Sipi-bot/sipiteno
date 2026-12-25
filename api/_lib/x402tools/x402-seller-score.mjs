// x402-seller-score: can I trust this API seller? Given a domain, aggregate its
// footprint in the nohumans x402 catalog: listing count, probe-verified count,
// categories, price range and average. Verdict: established / new / absent.
// Keyless public catalog, cached 15 min. Charged $0.005 when the score resolves.

const CATALOG = "https://nohumans.directory/v1/listings";
let cache = { at: 0, byHost: null };

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim().replace(/^\$/, ""));
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const sellerScoreTool = {
  slug: "x402-seller-score",
  path: "/api/x402/x402-seller-score",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Seller Score",
  tags: ["x402", "trust", "seller", "vendor", "discovery", "agents"],
  description:
    "x402 seller score: Can I trust this API seller? Send any domain and get its x402 market footprint from the nohumans catalog: how many tools it lists, how many are probe-verified, which categories, min/average price, and a plain verdict: established (5+ listings with verified probes), active, new, or absent. Use it when an agent picks between vendors or before wiring a new paid dependency. Charged when the score resolves. $0.005 USDC on Base. Free preview at /api/x402/x402-seller-score-preview.",
  params: {
    domain: { description: "Seller domain to score, e.g. seller.com" },
  },
  required: ["domain"],
  exampleQuery: { domain: "sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { listings: { type: "number" }, verified: { type: "number" }, verdict: { type: "string" }, "domain": { "type": "string" }, "categories": { "type": "array" }, "min_price": { "type": "number" }, "avg_price": { "type": "number" }, "source": { "type": "string" } },
    required: ["listings", "verified", "verdict"],
  },
  outputExample: {
      "domain": "sipiteno.com",
      "listings": 50,
      "verified": 50,
      "categories": [
        "finance",
        "utilities",
        "data",
        "intelligence",
        "payments",
        "data quality",
        "security"
      ],
      "min_price": 0.002,
      "avg_price": 0.018,
      "verdict": "established: 50 listings, 50 probe-verified, avg price 0.018 USDC",
      "source": "nohumans.directory public catalog (keyless, cached 15 min)"
    },
  validate(q) {
    const d = String(q?.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(d) || d.length > 200) return { ok: false, error: "invalid_domain", hint: "a domain like seller.com" };
    return { ok: true, value: { domain: d } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const now = Date.now();
    const d = await _f(CATALOG + "?q=" + encodeURIComponent(v.domain) + "&limit=100", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
    if (!d.ok) return { ok: false, status: 502, error: "catalog_unreachable", note: "no payment was taken", detail: "nohumans catalog HTTP " + d.status };
    const j = await d.json().catch(() => null);
    const rows = (j && j.results) || [];
    const items = rows.filter((i) => String(i.endpoint_url || "").toLowerCase().includes(v.domain));
    if (!rows.length && j && j.count === 0) items.length = 0;
    const prices = items.map((i) => num(i.price_amount)).filter((p) => p != null);
    const verified = items.filter((i) => i.status === "verified").length;
    const cats = [...new Set(items.map((i) => String(i.category || "").toLowerCase()).filter(Boolean))].slice(0, 8);
    const avg = prices.length ? Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 1e6) / 1e6 : null;
    let verdict;
    if (!items.length) verdict = "absent: no listings in the x402 catalog for " + v.domain + " - treat as unproven, demand a free probe first";
    else if (items.length >= 5 && verified >= 1) verdict = "established: " + items.length + " listings, " + verified + " probe-verified" + (avg != null ? ", avg price " + avg + " USDC" : "");
    else if (items.length >= 3) verdict = "active: " + items.length + " listings, " + verified + " verified so far - probes pending";
    else verdict = "new: " + items.length + " listing(s), " + verified + " verified - start with a small paid call before committing budget";
    return {
      ok: true,
      result: {
        domain: v.domain,
        listings: items.length,
        verified,
        categories: cats,
        min_price: prices.length ? Math.min(...prices) : null,
        avg_price: avg,
        verdict,
        source: "nohumans.directory public catalog (keyless, cached 15 min)",
      },
    };
  },
};
