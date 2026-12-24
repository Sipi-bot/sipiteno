// Company Enrich: firmographic profile of a company website, for B2B prospecting
// and research agents. Deterministic parse of the company's own homepage and a few
// standard pages (about/contact/pricing/careers/docs) plus the tech-stack signals
// the page markup exposes. No paid data sources, nothing stored. Charged only
// when the site is actually reached and parsed.
const UA = "SipitenoCompanyEnrich/1.0 (x402; contact: sales@sipiteno.com)";
const SOCIAL_RE = /https?:\/\/(?:www\.)?(linkedin\.com\/(?:company|in)\/[A-Za-z0-9_.\-]+|x\.com\/[A-Za-z0-9_]+|twitter\.com\/[A-Za-z0-9_]+|github\.com\/[A-Za-z0-9_.\-]+(?:\/[A-Za-z0-9_.\-]+)?|youtube\.com\/(?:@|channel\/|c\/)[A-Za-z0-9_.\-]+|instagram\.com\/[A-Za-z0-9_.\-]+|facebook\.com\/[A-Za-z0-9_.\-]+|crunchbase\.com\/organization\/[A-Za-z0-9_.\-]+|tiktok\.com\/@[A-Za-z0-9_.\-]+)/g;
const EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
const TECH_MARKERS = [
  ["wordpress", ["wp-content", "wp-includes", "/wp-json"]],
  ["shopify", ["cdn.shopify.com", "shopify.js", "myshopify"]],
  ["wix", ["static.wixstatic.com", "wix.com"]],
  ["squarespace", ["squarespace.com", "squarespace"]],
  ["webflow", ["webflow"]],
  ["next.js", ["__NEXT_DATA__", "/_next/"]],
  ["nuxt", ["__NUXT__", "/_nuxt/"]],
  ["gatsby", ["gatsby-image", "___gatsby"]],
  ["react", ["data-reactroot", "react.production"]],
  ["vue", ["data-v-", "vue.runtime"]],
  ["stripe", ["js.stripe.com"]],
  ["paypal", ["paypal.com"]],
  ["shop-pay", ["shop.app"]],
  ["google-analytics", ["googletagmanager.com", "gtag(", "google-analytics.com"]],
  ["segment", ["cdn.segment.com"]],
  ["hubspot", ["js.hs-scripts.com", "hsforms"]],
  ["klaviyo", ["klaviyo"]],
  ["intercom", ["intercom"]],
  ["drift", ["drift.com"]],
  ["cloudflare", ["/cdn-cgi/"]],
  ["tailwind", ["tailwind"]],
  ["font-awesome", ["font-awesome", "fontawesome"]],
  ["react-router", []],
  ["mailchimp", ["chimpstatic", "list-manage"]],
  ["calendly", ["calendly"]],
  ["zendesk", ["zendesk"]],
  ["salesforce", ["salesforce"]],
  ["hotjar", ["hotjar"]],
];
const KEY_PAGES = ["/about", "/contact", "/pricing", "/careers", "/docs", "/blog"];

function hostFromInput(raw) {
  let s = String(raw || "").trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0].replace(/\.$/, "");
  if (/[^\x00-\x7f]/.test(s)) {
    try { s = new URL("http://" + s).hostname; } catch { return null; }
  }
  return /^[a-z0-9][a-z0-9.\-]*\.[a-z]{2,}$/.test(s) ? s : null;
}

function meta(html, re) {
  const m = html.match(re);
  return m ? m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim() : null;
}

export function parseCompany(html, headers, finalUrl, domain) {
  const name =
    meta(html, /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) ||
    meta(html, /<meta[^>]+name=["']application-name["'][^>]+content=["']([^"']+)["']/i) ||
    (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [null, null])[1] &&
      String((html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1]).split(/\s*[|\u2013\u2014\u2012:\-]\s*/)[0].trim() ||
    null;
  const description =
    meta(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    meta(html, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  const lang = (html.match(/<html[^>]+lang=["']([a-z\-]{2,10})["']/i) || [null, null])[1] || null;

  const socials = [];
  const seenS = new Set();
  for (const m of String(html).matchAll(SOCIAL_RE)) {
    const u = m[1];
    const key = u.toLowerCase().split("?")[0];
    if (!seenS.has(key) && socials.length < 12) { seenS.add(key); socials.push("https://" + key); }
  }

  const emails = [];
  const seenE = new Set();
  const text = String(html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
  const own = new Set([domain, "www." + domain]);
  const pushEmail = (e) => {
    e = e.toLowerCase().replace(/\.$/, "");
    if (e.length > 60 || /\.(png|jpe?g|gif|svg|webp|css|js)$/.test(e)) return;
    if (own.has(e.split("@")[1]) || ["info", "contact", "hello", "sales", "support", "office", "team", "hi"].includes(e.split("@")[0])) {
      if (!seenE.has(e) && emails.length < 8) { seenE.add(e); emails.push(e); }
    } else if (!seenE.has(e) && emails.length < 8) { seenE.add(e); emails.push(e); }
  };
  for (const m of String(html).matchAll(/mailto:([^"'?>\s]+)/gi)) pushEmail(decodeURIComponent(m[1]));
  for (const m of text.matchAll(EMAIL_RE)) pushEmail(m[0]);

  const phones = [...new Set((String(html).match(/tel:\+?[0-9().\-\s]{7,20}/gi) || []).map((p) => p.slice(4).trim()))].slice(0, 4);

  const tech = [];
  const hay = String(html) + " " + JSON.stringify(headers || {});
  for (const [label, markers] of TECH_MARKERS) if (markers.some((mk) => hay.toLowerCase().includes(mk))) tech.push(label);
  const generator = (headers && headers["x-generator"]) || meta(html, /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i);
  if (generator && !tech.some((t) => generator.toLowerCase().includes(t))) tech.unshift(String(generator).slice(0, 40));

  let address = null;
  const addr = html.match(/"postalAddress"\s*:\s*\{[^}]*"streetAddress"\s*:\s*"([^"]+)"/i) || html.match(/"address"\s*:\s*\{[^}]*"streetAddress"\s*:\s*"([^"]+)"/i);
  if (addr) address = addr[1];

  return { name, description: description ? description.slice(0, 300) : null, lang, emails, phones, socials, tech_stack: tech.slice(0, 15), address };
}

export const companyEnrichTool = {
  slug: "company-enrich",
  path: "/api/x402/company-enrich",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Company Enrich",
  tags: ["company", "enrichment", "b2b", "leads", "firmographics", "tech-stack", "prospecting", "gtm"],
  description:
    "Enrich a company from its domain for B2B prospecting agents. Deterministic parse of the company's own site: official name, description, contact e-mails and phone numbers, social profiles (LinkedIn, X, GitHub, YouTube and more), postal address when the site exposes one, detected tech stack (WordPress, Shopify, Next.js, Stripe, HubSpot, analytics), site language and which standard pages exist. $0.02 USDC on Base. Not charged if the site cannot be reached.",
  params: { domain: { description: "Company domain or any URL on the site, e.g. stripe.com or https://linear.app/about" } },
  required: ["domain"],
  exampleQuery: { domain: "linear.app" },
  outputSchema: {
    type: "object",
    properties: { domain: { type: "string" }, name: { type: ["string", "null"] }, description: { type: ["string", "null"] }, emails: { type: "array", items: { type: "string" } }, socials: { type: "array", items: { type: "string" } }, tech_stack: { type: "array", items: { type: "string" } }, identity_score: { type: "number" }, "lang": { "type": "string" }, "phones": { "type": "array" }, "address": { "type": ["string", "null"] }, "key_pages": { "type": "object" }, "pages_checked": { "type": "array" }, "fetched_url": { "type": "string" }, "checked_at": { "type": "string" }, "note": { "type": "string" } },
    required: ["domain", "identity_score"],
  },
  outputExample: {
      "domain": "linear.app",
      "name": "Linear",
      "description": "Linear is the product development system for teams and agents. Bring customers, plans, code, and reviews together in one purpose-built system.",
      "lang": "en",
      "emails": [],
      "phones": [],
      "socials": [
        "https://x.com/linear",
        "https://github.com/linear",
        "https://youtube.com/@linear"
      ],
      "tech_stack": [
        "next.js",
        "intercom",
        "cloudflare",
        "zendesk",
        "salesforce"
      ],
      "address": null,
      "key_pages": {
        "/contact": 200,
        "/careers": 200,
        "/docs": 200,
        "/pricing": 200,
        "/about": 200,
        "/blog": 200
      },
      "pages_checked": [
        "/about",
        "/contact",
        "/pricing",
        "/careers",
        "/docs",
        "/blog"
      ],
      "identity_score": 70,
      "fetched_url": "https://linear.app/",
      "checked_at": "2026-12-14T12:48:33.581Z",
      "note": "Parsed from public pages of the company site only. Absence of a field means the site does not expose it, not that the company lacks it."
    },
  validate(q) {
    const domain = hostFromInput(q.domain);
    if (!domain) return { ok: false, error: "invalid_domain", hint: "domain=stripe.com" };
    return { ok: true, value: { domain } };
  },
  async run({ domain }, { fetch: fetchImpl }) {
    fetchImpl = fetchImpl || globalThis.fetch;
    let html = null, headers = {}, finalUrl = null, lastErr = "unreachable";
    for (const url of ["https://" + domain + "/", "https://www." + domain + "/", "http://" + domain + "/"]) {
      try {
        const r = await fetchImpl(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
        const h = {};
        for (const [k, v] of (r.headers || new Map())) h[String(k).toLowerCase()] = String(v).slice(0, 80);
        if (r.ok && String(h["content-type"] || "").includes("text/html")) {
          html = await r.text(); headers = h; finalUrl = (r.url || url); lastErr = null; break;
        }
        lastErr = "http_" + r.status;
      } catch (e) { lastErr = String(e.message || e).slice(0, 60); }
    }
    if (!html) return { ok: false, status: 502, error: "site_unreachable", details: lastErr, note: "no payment was taken; please retry or check the domain" };
    const parsed = parseCompany(html, headers, finalUrl, domain);
    const keyPages = {};
    await Promise.all(KEY_PAGES.map(async (p) => {
      try {
        const r = await fetchImpl("https://" + domain + p, { method: "GET", headers: { "User-Agent": UA, Range: "bytes=0-2000" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
        keyPages[p] = r.status;
      } catch { keyPages[p] = 0; }
    }));
    const key_pages = Object.fromEntries(Object.entries(keyPages).filter(([p, s]) => s && s !== 404));
    let score = 0;
    if (parsed.name) score += 30;
    if (parsed.description) score += 20;
    if (parsed.emails.length) score += 20;
    if (parsed.socials.length) score += 20;
    if (parsed.address) score += 10;
    const result = {
      domain,
      ...parsed,
      key_pages,
      pages_checked: KEY_PAGES,
      identity_score: score,
      fetched_url: finalUrl,
      checked_at: new Date().toISOString(),
      note: "Parsed from public pages of the company site only. Absence of a field means the site does not expose it, not that the company lacks it.",
    };
    return { ok: true, result };
  },
};
