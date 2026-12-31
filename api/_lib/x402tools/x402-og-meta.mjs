// x402-og-meta: link unfurl data for any URL, keyless.
// Agents composing chats, emails and dashboards constantly
// need the title, description and preview image of a link.
// We fetch the URL and return Open Graph + Twitter card meta
// with sane fallbacks to <title>. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-og-meta-preview.

function pick(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, "i");
  const alt = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, "i");
  const m = html.match(re) || html.match(alt);
  return m ? m[1].trim() : null;
}

import { guardedFetch } from "../ssrf-guard.mjs";

export const ogMetaTool = {
  slug: "x402-og-meta",
  path: "/api/x402/x402-og-meta",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno OG Meta",
  tags: ["web", "link-preview", "content"],
  description:
    "Link unfurl data for any URL, keyless: fetches the page and returns Open Graph title, description, image, site name, Twitter card fields and favicon, falling back to <title> and meta description. Send url=https://example.com. $0.002 USDC on Base. Preview at /api/x402/x402-og-meta-preview.",
  params: {
    url: { description: "URL to unfurl, e.g. https://example.com" },
  },
  required: ["url"],
  exampleQuery: { url: "https://github.com" },
  outputSchema: { type: "object", properties: { title: { type: "string" }, "url": { "type": "string" }, "final_url": { "type": "string" }, "status": { "type": "number" }, "description": { "type": "string" }, "image": { "type": "string" }, "site_name": { "type": "string" }, "type": { "type": "string" }, "twitter_card": { "type": "string" }, "favicon": { "type": "string" } }, required: ["title"] },
  outputExample: {
      "url": "https://github.com",
      "final_url": "https://github.com/",
      "status": 200,
      "title": "GitHub · Change is constant. GitHub keeps you ahead. · GitHub",
      "description": "Join the world&#39;s most widely adopted, AI-powered developer platform where millions of developers, businesses, and the largest open source community build software that advances humanity.",
      "image": "https://images.ctfassets.net/8aevphvgewt8/76epZKB2wF998m4e4bLLXn/c505f20b00ec70b88b1be5aec42c4be4/OG_image.jpg",
      "site_name": "GitHub",
      "type": "object",
      "twitter_card": "summary_large_image",
      "favicon": "https://github.com/favicon.ico"
    },
  validate(q) {
    let u = String(q?.url ?? "").trim();
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = "https://" + u;
    try { const p = new URL(u); if (p.protocol !== "https:" && p.protocol !== "http:") return { ok: false, error: "bad_url" }; return { ok: true, value: { url: u } }; }
    catch { return { ok: false, error: "bad_url" }; }
  },
  async run(v) {
    try {
      const res = await guardedFetch(v.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; SipiBot/1.0)" }, signal: AbortSignal.timeout(5000) });
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("html")) return { ok: true, result: { url: v.url, status: res.status, content_type: ct, title: null, note: "not_html" } };
      let html = await res.text();
      html = html.slice(0, 400000);
      const titleTag = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1]?.trim() || null;
      const out = {
        url: v.url,
        final_url: res.url,
        status: res.status,
        title: pick(html, "og:title") || titleTag,
        description: pick(html, "og:description") || pick(html, "description"),
        image: pick(html, "og:image") || pick(html, "twitter:image"),
        site_name: pick(html, "og:site_name"),
        type: pick(html, "og:type"),
        twitter_card: pick(html, "twitter:card"),
        favicon: `https://${new URL(res.url).host}/favicon.ico`,
      };
      return { ok: true, result: out };
    } catch (e) { return { ok: false, status: 502, error: "fetch_failed", body: { url: v.url } }; }
  },
};
