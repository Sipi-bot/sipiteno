// x402-url-normalize: normalize a list of URLs so duplicates
// collapse, offline. Crawlers, sitemaps and analytics exports
// carry the same page as example.com/page, https://Example.com/
// page/ and https://example.com/page?utm_source=x. Send urls=
// (newline or comma separated, up to 5000) to get each URL
// normalized: lowercase scheme and host, default ports dropped,
// trailing slashes dropped on paths, tracking params (utm_*, gclid,
// fbclid, msclkid, ref and friends) stripped, empty queries and
// fragments removed, plus a canonical key and the deduplicated
// set. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-url-normalize-preview.

export const urlNormalizeTool = {
  slug: "x402-url-normalize",
  path: "/api/x402/x402-url-normalize",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 URL Normalize",
  tags: ["seo", "data"],
  description:
    "x402-url-normalize Normalize a list of URLs so duplicates collapse, offline. Crawlers, sitemaps and analytics exports carry the same page as example.com/page, https://Example.com/page/ and example.com/page?utm_source=x. $0.002/call.",
  params: {
    urls: { description: "URLs, newline or comma separated", example: "https://Example.com/Page/?utm_source=x, example.com/page" },
  },
  required: ["urls"],
  exampleQuery: { urls: "https://Example.com/Page/?utm_source=x" },
  outputSchema: { type: "object", properties: { normalized: { type: "array" }, unique: { type: "array" }, count: { type: "number" }, unique_count: { type: "number" } }, required: ["normalized", "unique", "count", "unique_count"] },
  outputExample: {
      "normalized": [
        {
          "raw": "https://Example.com/Page/?utm_source=x",
          "canonical": "https://example.com/Page"
        }
      ],
      "unique": [
        "https://example.com/Page"
      ],
      "count": 1,
      "unique_count": 1
    },
  validate(q) {
    const urls = String(q?.urls ?? "");
    if (!urls.trim()) return { ok: false, error: "missing_urls" };
    const list = urls.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
    if (list.length > 5000) return { ok: false, error: "too_many" };
    return { ok: true, value: { list } };
  },
  async run(v) {
    if (!v || typeof v !== "object" || !Array.isArray(v.list)) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const TRACK = /^(utm_|gclid|fbclid|msclkid|dclid|twclid|mc_cid|mc_eid|igshid|ref|referrer|ref_src)$/;
    const normalize = (raw) => {
      let s = raw.trim();
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
      try { s = new URL(s).href; } catch { return null; }
      const u = new URL(s);
      u.protocol = u.protocol.toLowerCase();
      u.hostname = u.hostname.toLowerCase();
      if ((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443")) u.port = "";
      u.hash = "";
      const keep = new URLSearchParams();
      for (const [k, val] of u.searchParams) { const lk = k.toLowerCase(); if (!TRACK.test(lk) && !lk.startsWith("utm_")) keep.append(lk, val); }
      u.search = keep.toString();
      let path = u.pathname.replace(/\/+$/, "") || "/";
      return u.origin + path + u.search;
    };
    const seen = new Set();
    const normalized = [];
    const unique = [];
    for (const raw of v.list) {
      const canonical = normalize(raw);
      if (canonical === null) { normalized.push({ raw, error: "unparseable" }); continue; }
      normalized.push({ raw, canonical });
      if (!seen.has(canonical)) { seen.add(canonical); unique.push(canonical); }
    }
    return { ok: true, result: { normalized, unique, count: normalized.length, unique_count: unique.length } };
  },
};
