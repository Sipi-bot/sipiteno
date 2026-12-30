// x402-seller-score: can I trust this API seller? Given a domain, aggregate its
// footprint in the nohumans x402 catalog: listing count, probe-verified count,
// categories, price range and average. Verdict: established / new / absent.
// Keyless public catalog, cached 15 min. Charged $0.005 when the score resolves.

const CATALOG = "https://nohumans.directory/v1/listings";
let cache = { at: 0, byHost: null };
import { guardedFetch } from "../ssrf-guard.mjs";
import { extractRequirements } from "./near-rail-fit.mjs";

// Live wall probe: GET up to 2 listed endpoints, read the 402 challenge from
// PAYMENT-REQUIRED header / WWW-Authenticate / challenge body. Sellers whose
// walls only speak headers used to score "quiet" - header terms now count.
async function probeWall(url, fetchImpl = fetch) {
  try {
    const res = await (fetchImpl || guardedFetch)(url, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) sipiteno-seller-score/1.1", Accept: "application/json,*/*" },
    }, fetchImpl ? { deadlineMs: 6000 } : undefined);
    const status = res.status;
    const bodyText = await res.text().catch(() => "");
    const ev = extractRequirements({
      status,
      bodyText,
      contentType: res.headers.get("content-type") || "",
      payRequiredB64: res.headers.get("payment-required") || "",
      wwwAuthenticate: res.headers.get("www-authenticate") || "",
    });
    if (!ev.source) return { url, status, wall: null };
    const req = ev.req || {};
    return {
      url,
      status,
      wall: {
        via: ev.source,
        x402_version: ev.x402Version,
        scheme: req.scheme || null,
        network: req.network || null,
        amount: req.amount != null ? req.amount : req.maxAmountRequired || null,
        payto: req.payTo || req.payto || null,
        accepts_count: ev.acceptsCount,
      },
    };
  } catch (e) {
    return { url, status: null, wall: null, error: String(e && e.message || e).slice(0, 120) };
  }
}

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
    "x402 seller score: Can I trust this API seller? Send any domain and get its x402 footprint: nohumans catalog stats (listings, probe-verified count, categories, min/avg price) PLUS a live check of up to 2 listed walls - the 402 challenge is parsed from PAYMENT-REQUIRED header, WWW-Authenticate or body accepts[], so header-only walls count. Verdict: established, active, new, or absent. Charged when the score resolves. $0.005 USDC on Base. Free preview at /api/x402/x402-seller-score-preview.",
  params: {
    domain: { description: "Seller domain to score, e.g. seller.com" },
  },
  required: ["domain"],
  // url= alias (30 Dec 2026, repeat buyer Agorean hit this: listing page links
  // use url=; preview/paid wrappers whitelist tool.params and apply these
  // aliases before validate, so the alias must be declared here too).
  paramAliases: { url: "domain" },
  exampleQuery: { domain: "sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: { listings: { type: "number" }, verified: { type: "number" }, verdict: { type: "string" }, "domain": { "type": "string" }, "categories": { "type": "array" }, "min_price": { "type": "number" }, "avg_price": { "type": "number" }, "wall_check": { "type": ["object", "null"] }, "source": { "type": "string" } },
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
    // Accept url= as an alias for domain= (buyers coming from url= tools like
    // x402-readiness-verdict try url= first; a full https:// URL normalizes).
    const raw = String(q?.domain || q?.url || "").trim();
    const d = raw.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(d) || d.length > 200) return { ok: false, error: "invalid_domain", hint: "a domain like seller.com (url= accepted and normalized)" };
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

    // Live wall check: sellers whose 402 speaks only headers (PAYMENT-REQUIRED /
    // WWW-Authenticate) used to score quiet. Probe up to 2 listed endpoints and
    // let their challenge terms count in the score.
    let wall_check = null;
    const probeUrls = [...new Set(items.map((i) => String(i.endpoint_url || "").trim()).filter((u) => /^https:\/\//i.test(u)))].slice(0, 2);
    if (probeUrls.length) {
      const probes = [];
      for (const u of probeUrls) probes.push(await probeWall(u, fetchImpl));
      const walls = probes.filter((p) => p.wall);
      wall_check = {
        probed: probes.length,
        walls_found: walls.length,
        via_header: walls.filter((p) => p.wall.via === "payment_required_header").length,
        via_www_authenticate: walls.filter((p) => p.wall.via === "www_authenticate").length,
        via_challenge_body: walls.filter((p) => p.wall.via === "challenge_body").length,
        schemes: [...new Set(walls.map((p) => p.wall.scheme).filter(Boolean))],
        networks: [...new Set(walls.map((p) => p.wall.network).filter(Boolean))].slice(0, 5),
        probes: probes.map((p) => ({ url: p.url, status: p.status, wall: p.wall })),
      };
      if (walls.length) {
        verdict += "; live wall check: " + walls.length + "/" + probes.length + " listed endpoints answer with a parsable x402 challenge (" + walls.map((p) => p.wall.via).join(", ") + ")";
      } else {
        verdict += "; live wall check: listed endpoints did not answer with a parsable x402 challenge - demand a live probe before budget";
      }
    }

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
        wall_check,
        source: "nohumans.directory public catalog (keyless, cached 15 min) + live wall probe",
      },
    };
  },
};
