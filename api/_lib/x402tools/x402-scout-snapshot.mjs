// x402-scout-snapshot: the weekly market snapshot as a paid endpoint. Given an
// optional seller domain, aggregate the x402 listing market across two public
// catalogs (402directory.com, paidbybots.com): total listings, distinct sellers,
// price band, top sellers, and the domain's footprint in each catalog with a
// plain verdict. Keyless public data, cached 30 min. Charged $0.01 when the
// snapshot resolves. Never throws.

const DIRECTORY = "https://402directory.com/api/directory";
const PBB = "https://paidbybots.com/api/catalog?limit=1000&offset=";
const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", Accept: "application/json" };
const TTL = 30 * 60 * 1000;
let cache = { at: 0, data: null };

const domain = (u) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return null; } };
const trim = (u) => String(u || "").replace(/\/+$/, "").trim();
const num = (v) => {
  const n = Number(String(v ?? "").trim().replace(/^\$/, ""));
  return Number.isFinite(n) && n > 0 && n < 1e9 ? n : null;
};
const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];

async function getJSON(url, f) {
  const r = await f(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function loadMarket(f) {
  const now = Date.now();
  if (cache.data && now - cache.at < TTL) return cache.data;
  const [dirRes, pbbRes] = await Promise.allSettled([
    getJSON(DIRECTORY, f),
    (async () => {
      const out = [];
      for (let off = 0; off <= 5000; off += 1000) {
        const j = await getJSON(PBB + off, f);
        const l = j.listings || [];
        if (!l.length) break;
        for (const x of l) {
          const prov = x.provider_name;
          const seller = typeof prov === "object" && prov ? (prov.name || prov.domain || null)
            : (typeof prov === "string" && prov ? prov : null);
          out.push({ url: trim(x.endpoint_url), seller: seller || domain(x.endpoint_url), price: num(x.price_usdc), category: String(x.category || "").trim() });
        }
        if (l.length < 1000) break;
      }
      return out;
    })(),
  ]);
  const failed = [];
  const dirEntries = dirRes.status === "fulfilled"
    ? (dirRes.value.entries || []).map((e) => ({ url: trim(e.endpoint || e.url), seller: e.provider_name || domain(e.endpoint || e.url), price: num(e.price_usdc), category: String(e.category || "").trim() }))
    : (failed.push("402directory"), []);
  const pbbEntries = pbbRes.status === "fulfilled" ? pbbRes.value : (failed.push("paidbybots"), []);
  if (!dirEntries.length && !pbbEntries.length) throw new Error("catalogs_unreachable");
  cache = { at: now, data: { dirEntries, pbbEntries, failed } };
  return cache.data;
}

function summarize(entries) {
  const sellers = {};
  for (const e of entries) { const k = e.seller || "unknown"; sellers[k] = (sellers[k] || 0) + 1; }
  const prices = entries.map((e) => e.price).filter((p) => p != null).sort((a, b) => a - b);
  const top = Object.entries(sellers).sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([seller, listings]) => ({ seller, listings }));
  return {
    listings: entries.length,
    distinct_sellers: Object.keys(sellers).length,
    median_price: prices.length ? Math.round(pct(prices, 0.5) * 1e6) / 1e6 : null,
    p75_price: prices.length ? Math.round(pct(prices, 0.75) * 1e6) / 1e6 : null,
    top_sellers: top,
  };
}

// Test hook: clear the module-level 30 min cache.
export function __resetScoutCache() { cache = { at: 0, data: null }; }

export const scoutSnapshotTool = { slug: "x402-scout-snapshot",
  path: "/api/x402/x402-scout-snapshot",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno x402 Scout Snapshot",
  tags: ["x402", "market", "intelligence", "seller", "catalog", "scout"],
  description:
    "x402 scout snapshot: What does the paid-agent market look like right now? Aggregate of the x402 listing market across 402directory and PaidByBots: total listings, distinct sellers, median and p75 price, top sellers, and - for any domain you pass - that seller's footprint in each catalog with a plain verdict. Weekly-cadence data the Catalog Scout subscription is built on. Charged when the snapshot resolves. $0.01 USDC on Base. Free preview at /api/x402/x402-scout-snapshot-preview.",
  params: {
    domain: { description: "Optional seller domain to profile across catalogs, e.g. seller.com" },
  },
  required: [],
  exampleQuery: { domain: "segmara.com" },
  outputSchema: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
      market: {
        type: "object",
        properties: {
          directory_listings: { type: "number" },
          paidbybots_listings: { type: "number" },
          total_listings: { type: "number" },
          distinct_sellers: { type: "number" },
          median_price: { type: ["number", "null"] },
          p75_price: { type: ["number", "null"] },
          top_sellers: { type: "array" },
        },
        required: ["directory_listings", "paidbybots_listings", "total_listings", "distinct_sellers", "top_sellers"],
      },
      domain_footprint: {
        type: ["object", "null"],
        properties: {
          domain: { type: "string" },
          directory: { type: "number" },
          paidbybots: { type: "number" },
          total: { type: "number" },
          categories: { type: "array" },
          min_price: { type: ["number", "null"] },
          avg_price: { type: ["number", "null"] },
          verdict: { type: "string" },
        },
        required: ["domain", "total", "verdict"],
      },
      sources_partial: { type: "array" },
      generated_at: { type: "string" },
      source: { type: "string" },
    },
    required: ["market", "domain_footprint", "generated_at", "source"],
  },
  outputExample: {
    ok: true,
    market: {
      directory_listings: 2519,
      paidbybots_listings: 4799,
      total_listings: 7318,
      distinct_sellers: 214,
      median_price: 0.002,
      p75_price: 0.005,
      top_sellers: [
        { seller: "sipiteno.com", listings: 2250 },
        { seller: "mythos.minia2a.uk", listings: 151 },
        { seller: "segmara.com", listings: 53 },
      ],
    },
    domain_footprint: {
      domain: "segmara.com",
      directory: 53,
      paidbybots: 12,
      total: 65,
      categories: ["finance", "data"],
      min_price: 0.002,
      avg_price: 0.0115,
      verdict: "established: 65 listings across 2 catalogs, 53 in 402directory",
    },
    sources_partial: [],
    generated_at: "2026-12-17T20:00:00.000Z",
    source: "402directory.com + paidbybots.com public catalogs (keyless, cached 30 min)",
  },
  validate(q) {
    const raw = String(q?.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!raw) return { ok: true, value: { domain: null } };
    if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(raw) || raw.length > 200) return { ok: false, error: "invalid_domain", hint: "a domain like seller.com, or omit for market-wide totals" };
    return { ok: true, value: { domain: raw } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    let m;
    try {
      m = await loadMarket(_f);
    } catch (e) {
      return { ok: false, status: 502, error: "catalogs_unreachable", note: "no payment was taken", detail: String(e.message || e).slice(0, 120) };
    }
    const all = [...m.dirEntries, ...m.pbbEntries];
    const sellers = new Set(all.map((e) => e.seller).filter(Boolean));
    const market = { ...summarize(all), directory_listings: m.dirEntries.length, paidbybots_listings: m.pbbEntries.length, total_listings: all.length };
    let footprint = null;
    if (v.domain) {
      const inDir = m.dirEntries.filter((e) => e.seller === v.domain);
      const inPbb = m.pbbEntries.filter((e) => e.seller === v.domain);
      const mine = [...inDir, ...inPbb];
      const prices = mine.map((e) => e.price).filter((p) => p != null);
      const cats = [...new Set(mine.map((e) => e.category).filter(Boolean))].slice(0, 8);
      const avg = prices.length ? Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 1e6) / 1e6 : null;
      const total = mine.length;
      const verdict = total === 0
        ? "absent: no listings for " + v.domain + " in either catalog - treat the seller as unproven and demand a free probe first"
        : total >= 20
          ? "established: " + total + " listings across catalogs (" + inDir.length + " in 402directory, " + inPbb.length + " in PaidByBots)"
          : total >= 5
            ? "active: " + total + " listings across catalogs - growing seller, check price moves weekly"
            : "new: " + total + " listing(s) across catalogs - start with a small paid call before committing budget";
      footprint = {
        domain: v.domain,
        directory: inDir.length,
        paidbybots: inPbb.length,
        total,
        categories: cats,
        min_price: prices.length ? Math.min(...prices) : null,
        avg_price: avg,
        verdict,
      };
    }
    return {
      ok: true,
      market,
      domain_footprint: footprint,
      sources_partial: m.failed,
      generated_at: new Date().toISOString(),
      source: "402directory.com + paidbybots.com public catalogs (keyless, cached 30 min)",
    };
  },
};
