// x402-url-resolve: make URLs absolute, offline.
// Crawlers and scrapers keep finding relative links like /about
// or ../img/logo.png that mean nothing without a base. Send base=
// (the page the link came from) and rel= (the link itself) to get
// the joined absolute URL: fragments, query strings, ../ climbs
// and protocol-relative //cdn URLs are all handled by the URL
// standard, plus an origin= shortcut when you only need the
// scheme and host. Deterministic, no external calls.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-url-resolve-preview.

import { URL } from "url";

export const urlResolveTool = {
  slug: "x402-url-resolve",
  path: "/api/x402/x402-url-resolve",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 URL Resolve",
  tags: ["web", "dev"],
  description:
    "Make URLs absolute, offline. Crawlers find relative links like /about or ../img.png that mean nothing without a base. base= takes the page the link came from, rel= the link itself; the return is the joined absolute URL: ../ climbs, query strings, fragments and protocol-relative //cdn URLs follow the URL standard. origin=1 returns just scheme and host; an absolute rel= comes back normalized as-is. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-url-resolve-preview.",
  params: {
    base: { description: "Page the link came from", example: "https://example.com/blog/post" },
    rel: { description: "Link to resolve", example: "../img/logo.png" },
    origin: { description: "1 = return origin only", example: "1" },
  },
  required: [],
  exampleQuery: { base: "https://example.com/blog/post", rel: "../img/logo.png" },
  outputSchema: { type: "object", properties: { resolved: { type: "string" } }, required: ["resolved"] },
  outputExample: {
      "resolved": "https://example.com/img/logo.png"
    },
  validate(q) {
    const base = String(q?.base ?? "").trim();
    const rel = String(q?.rel ?? "").trim();
    if (!base || !rel) return { ok: false, error: "missing_input", hint: "base= and rel=" };
    if (base.length > 2048 || rel.length > 2048) return { ok: false, error: "too_long" };
    const o = q?.origin;
    if (o !== undefined && !["0", "1"].includes(String(o).trim())) return { ok: false, error: "invalid_origin", hint: "0 or 1" };
    try {
      const u = new URL(rel, base);
      return { ok: true, value: { resolved: u, origin: String(o ?? "0").trim() === "1" } };
    } catch {
      return { ok: false, error: "invalid_url", hint: "base must be an absolute URL" };
    }
  },
  async run(v) {
    if (!v || typeof v !== "object" || !(v.resolved instanceof URL)) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    if (v.origin) return { ok: true, result: { resolved: v.resolved.origin } };
    return { ok: true, result: { resolved: v.resolved.href } };
  },
};
