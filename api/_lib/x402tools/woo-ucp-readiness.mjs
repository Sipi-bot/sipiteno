// Woo UCP readiness: is one public WooCommerce store page ready for AI
// shopping assistants under WooCommerce 11.4 UCP? Checks the served page
// plus two same-origin documents (/.well-known/ucp and the sitemap)
// against the WooCommerce readiness list: price, images, brand, GTIN,
// HTTPS, payments, policy pages, sitemap, structured data, UCP profile.
// Merchant door. Buyer: WooCommerce merchant or the agency serving them.
// Distinct from x402-ucp-readiness (validates a supplied UCP checkout
// payload) and from generic store-policy checks: this fetches the real
// store and verdicts the UCP surface an assistant would discover.
// Honest limits: one served page plus two same-origin documents. Admin
// settings, guest checkout, coming-soon mode and the full catalogue are
// not publicly observable, so anything not proven in public evidence is
// unable_to_check, never clean and never failing. It never places an
// order, creates a cart or logs in. Unable to fetch the main page is
// never a verdict: fetchPublicHtml fails closed (424/415, no charge).
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public page plus the same-origin UCP profile and sitemap as served to a crawler. Admin settings, guest checkout, coming-soon mode and the full catalogue cannot be observed publicly; unproven items are reported unable_to_check, not clean or failing. No cart or order was created. Not a legal or compliance verdict.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jsonLdBlocks(html) {
  const blocks = [];
  let invalid = 0;
  for (const m of String(html || "").matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { blocks.push(JSON.parse(m[1].trim())); } catch { invalid += 1; }
  }
  const flat = [];
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === "object") { flat.push(v); if (Array.isArray(v["@graph"])) v["@graph"].forEach(walk); }
  };
  blocks.forEach(walk);
  return { nodes: flat, invalid, count: blocks.length };
}

function typesOf(nodes) {
  const out = new Set();
  for (const n of nodes) {
    const t = n["@type"];
    (Array.isArray(t) ? t : [t]).forEach((x) => { if (x) out.add(String(x)); });
  }
  return [...out];
}

// Same-origin secondary document fetch. Redirects are followed once and
// only within the same origin, so a store cannot bounce the check to a
// private or third-party host. Any failure is unable_to_check upstream.
export async function fetchSameOriginDoc(origin, path, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const headers = { Accept: "application/json,application/xml,text/xml,*/*;q=0.5" };
  try {
    let url = new URL(path, origin).toString();
    for (let hop = 0; hop < 2; hop += 1) {
      const r = await fetchImpl(url, { headers, redirect: "manual", signal: AbortSignal.timeout(deps.timeoutMs || 5000) });
      if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.get("location")) {
        const next = new URL(r.headers.get("location"), url);
        if (next.origin !== origin) return { ok: false, status: r.status, error: "cross_origin_redirect" };
        url = next.toString();
        continue;
      }
      const text = (await r.text()).slice(0, 512 * 1024);
      return { ok: r.status >= 200 && r.status < 300, status: r.status, text, final_url: url };
    }
    return { ok: false, status: 0, error: "too_many_redirects" };
  } catch (e) {
    return { ok: false, status: 0, error: String((e && e.message) || "fetch_failed").slice(0, 80) };
  }
}

export function auditWooUcpHtml(html, finalUrl = "", docs = {}) {
  const src = String(html || "");
  const text = stripTags(src);
  const { nodes, invalid, count: ldCount } = jsonLdBlocks(src);
  const ldTypes = typesOf(nodes);
  const product = nodes.find((n) => (Array.isArray(n["@type"]) ? n["@type"] : [n["@type"]]).includes("Product")) || null;
  const bodyClass = (src.match(/<body[^>]*class\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
  const isProductPage = Boolean(product) || /\bsingle-product\b|\bproduct-type-(?:simple|variable|grouped|external)\b/i.test(bodyClass);
  const offers = product ? (Array.isArray(product.offers) ? product.offers[0] : product.offers) : null;
  const ldPrice = offers && (offers.price ?? offers.lowPrice);
  const priceMarkup = src.match(/woocommerce-Price-amount[^>]*>[\s\S]{0,120}?([\d][\d.,]*)/i);
  const brandNode = product && product.brand;
  const brandName = brandNode ? (typeof brandNode === "string" ? brandNode : brandNode.name) : null;
  const gtinRaw = product && (product.gtin13 || product.gtin12 || product.gtin8 || product.gtin14 || product.gtin);
  const gtin = gtinRaw ? String(gtinRaw).replace(/\D/g, "") : "";
  const anchors = [...src.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: m[1], label: stripTags(m[2]) }));
  const policyHit = (re) => anchors.find((a) => re.test(a.href) || re.test(a.label)) || null;
  const policies = {
    returns: policyHit(/refund|returns?|retour|widerruf/i),
    privacy: policyHit(/privacy|datenschutz/i),
    terms: policyHit(/terms|conditions|agb|tos/i),
    shipping: policyHit(/shipping|delivery|versand/i),
  };
  const paymentHit = text.match(/\b(?:visa|mastercard|amex|american express|paypal|stripe|apple pay|google pay|klarna|woocommerce payments)\b/i)
    || src.match(/(?:visa|mastercard|paypal|stripe|apple-pay|google-pay|klarna)[^"']*\.(?:png|svg|webp)/i);
  const wooHit = src.match(/wp-content\/plugins\/woocommerce[^"'\s]*/i) || src.match(/generator["'][^>]*WooCommerce[^"']*/i) || src.match(/\bwc-block-[a-z-]+/i);

  const findings = [];
  const add = (id, status, severity, evidence, detail) => findings.push({ id, status, severity, evidence: evidence || null, detail });

  add("https", /^https:\/\//i.test(String(finalUrl)) ? "pass" : "gap", "high",
    finalUrl || null,
    /^https:\/\//i.test(String(finalUrl)) ? "final URL is https, required for the UCP connection URL" : "final URL is not https; WooCommerce AI shopping requires a secure connection");

  add("woocommerce_detected", wooHit ? "pass" : "unable_to_check", "medium",
    wooHit ? snippet(src, src.indexOf(wooHit[0])) : null,
    wooHit ? "WooCommerce markers found in the served page" : "no WooCommerce markers in the served HTML; the store may be headless, cached or not WooCommerce, so Woo-specific items are read with care");

  const productOnly = (id, ok, severity, evidence, passDetail, gapDetail) => {
    if (!isProductPage) {
      add(id, "unable_to_check", severity, null, "not a product page as served; pass a product URL to check this item, it is not scored clean or failing here");
    } else {
      add(id, ok ? "pass" : "gap", severity, evidence, ok ? passDetail : gapDetail);
    }
  };

  productOnly("product_price", Boolean(ldPrice || priceMarkup), "high",
    ldPrice ? `JSON-LD offers price ${ldPrice}${offers.priceCurrency ? " " + offers.priceCurrency : ""}` : priceMarkup ? snippet(text, Math.max(0, text.indexOf(priceMarkup[1]))) : null,
    "product price is machine-readable on the page",
    "no price in Product structured data or WooCommerce price markup; channels will not list a product without a price");

  const ogImage = src.match(/property\s*=\s*["']og:image["'][^>]*content\s*=\s*["']([^"']+)["']/i)
    || src.match(/content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']og:image["']/i);
  const productImage = (product && product.image) || (src.match(/wp-post-image|woocommerce-product-gallery__image/i) ? "product gallery markup" : null);
  productOnly("product_images", Boolean(ogImage || productImage), "high",
    ogImage ? ogImage[1].slice(0, 160) : productImage ? String(Array.isArray(productImage) ? productImage[0] : productImage).slice(0, 160) : null,
    "product image is declared for agents and channels",
    "no og:image, Product image or gallery markup found; channels will not list a product without an image");

  const brandLink = anchors.find((a) => /\/brand\/|pa_brand/i.test(a.href));
  productOnly("product_brand", Boolean(brandName || brandLink), "medium",
    brandName ? `JSON-LD brand ${brandName}` : brandLink ? brandLink.href.slice(0, 160) : null,
    "brand is declared on the product",
    "no brand in Product structured data or a brand taxonomy link; brand is required by some channels");

  productOnly("product_gtin", [8, 12, 13, 14].includes(gtin.length), "medium",
    gtin ? `GTIN ${gtin}` : null,
    "GTIN present with a valid length; correctness against the physical product cannot be proven publicly",
    gtinRaw ? `GTIN value "${String(gtinRaw).slice(0, 40)}" is not 8, 12, 13 or 14 digits; a wrong GTIN is worse than a missing one` : "no GTIN in Product structured data; submit one only when it is correct for the physical product");

  if (paymentHit) {
    add("payments_visible", "pass", "medium", snippet(text, Math.max(0, text.toLowerCase().indexOf(String(paymentHit[0]).toLowerCase()))),
      "a payment method is named on the public page; whether checkout completes cannot be proven without an order");
  } else {
    add("payments_visible", "unable_to_check", "medium", null,
      "no payment method named on this page; the enabled gateway lives in admin and checkout, so this is not scored clean or failing");
  }

  const missingPolicies = Object.entries(policies).filter(([, v]) => !v).map(([k]) => k);
  const foundPolicies = Object.entries(policies).filter(([, v]) => v).map(([k, v]) => `${k}: ${v.href.slice(0, 120)}`);
  add("policy_pages", missingPolicies.length ? "gap" : "pass", "high",
    foundPolicies.length ? foundPolicies.join(" | ").slice(0, 300) : null,
    missingPolicies.length
      ? `no ${missingPolicies.join(", ")} policy link found in the served page anchors; returns, privacy and terms pages are required setup steps, shipping is suggested`
      : "returns, privacy, terms and shipping policy links are all present in the served page");

  const sitemap = docs.sitemap || null;
  if (!sitemap) {
    add("sitemap", "unable_to_check", "medium", null, "sitemap was not fetched in this run");
  } else if (sitemap.ok && /<(?:sitemapindex|urlset)[\s>]/i.test(sitemap.text || "")) {
    add("sitemap", "pass", "medium", sitemap.final_url, "sitemap document served and parseable as sitemapindex or urlset");
  } else if (sitemap.status === 404) {
    add("sitemap", "gap", "medium", sitemap.final_url || null, "neither /wp-sitemap.xml nor /sitemap.xml served a sitemap (404); agents and channels discover products more slowly without one");
  } else {
    add("sitemap", "unable_to_check", "medium", sitemap.final_url || null, `sitemap fetch returned status ${sitemap.status || "error"}${sitemap.error ? " (" + sitemap.error + ")" : ""}; not scored clean or failing`);
  }

  if (invalid > 0) {
    add("structured_data", "gap", "medium", `${invalid} invalid JSON-LD block(s), ${ldCount} parsed`, "at least one JSON-LD block does not parse, so agents reading it get nothing from that block");
  } else if (ldCount > 0) {
    add("structured_data", "pass", "medium", `JSON-LD types: ${ldTypes.join(", ").slice(0, 200) || "none named"}`, "structured data present and parseable");
  } else {
    add("structured_data", "gap", "medium", null, "no JSON-LD structured data in the served page; product facts then depend on scraping visible text");
  }

  const ucp = docs.ucp || null;
  if (!ucp) {
    add("ucp_profile", "unable_to_check", "high", null, "UCP profile was not fetched in this run");
  } else if (ucp.ok) {
    let parsed = null;
    try { parsed = JSON.parse(ucp.text || ""); } catch { /* handled below */ }
    const version = parsed && ((parsed.ucp && parsed.ucp.version) || parsed.version);
    const services = parsed && (parsed.services || (parsed.ucp && parsed.ucp.services) || parsed.capabilities);
    if (parsed && (version || services)) {
      add("ucp_profile", "pass", "high", `${ucp.final_url}${version ? " version " + version : ""}`.slice(0, 200),
        "UCP discovery profile served at /.well-known/ucp; an assistant can find the store connection URL");
    } else {
      add("ucp_profile", "gap", "high", ucp.final_url, "/.well-known/ucp answered but is not a recognisable UCP profile JSON with version or services");
    }
  } else if (ucp.status === 404) {
    add("ucp_profile", "gap", "high", ucp.final_url || null,
      "/.well-known/ucp returned 404; AI shopping is off, the store is below WooCommerce 11.4, or coming-soon mode hides it");
  } else {
    add("ucp_profile", "unable_to_check", "high", ucp.final_url || null,
      `UCP profile fetch returned status ${ucp.status || "error"}${ucp.error ? " (" + ucp.error + ")" : ""}; not scored clean or failing`);
  }

  const weight = { high: 3, medium: 2, low: 1 };
  let earned = 0, possible = 0;
  for (const f of findings) {
    if (f.status === "unable_to_check") continue;
    possible += weight[f.severity] || 1;
    if (f.status === "pass") earned += weight[f.severity] || 1;
  }
  const score = possible ? Math.round((100 * earned) / possible) : 0;
  const gaps = findings.filter((f) => f.status === "gap");
  const verdict = gaps.some((f) => f.severity === "high") ? "fail" : gaps.length || findings.some((f) => f.status === "unable_to_check") ? "review" : "pass";

  return {
    score,
    verdict,
    is_product_page: isProductPage,
    signals: {
      woocommerce_detected: Boolean(wooHit),
      json_ld_blocks: ldCount,
      json_ld_invalid: invalid,
      json_ld_types: ldTypes,
      policies_found: Object.fromEntries(Object.entries(policies).map(([k, v]) => [k, Boolean(v)])),
      ucp_profile_status: ucp ? ucp.status : null,
      sitemap_status: sitemap ? sitemap.status : null,
    },
    findings,
    issues: gaps.map((f) => ({ id: f.id, severity: f.severity, detail: f.detail })),
  };
}

export const wooUcpReadinessTool = {
  slug: "woo-ucp-readiness",
  path: "/api/x402/woo-ucp-readiness",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Woo UCP Check",
  tags: ["woocommerce", "ucp", "ecommerce", "merchant", "ai-shopping"],
  description:
    "WooCommerce UCP readiness check for Woo merchants and the agencies serving them (max 4 MB page, SSRF-guarded): fetches one public store or product page plus the same-origin /.well-known/ucp profile and sitemap, and verdicts the WooCommerce 11.4 AI shopping readiness list, price, images, brand, GTIN, HTTPS, payments, policy pages, sitemap, structured data and the UCP profile, each finding with observed evidence or an explicit unable_to_check note. Admin settings, guest checkout and the full catalogue are not publicly observable and are never scored clean or failing. No cart or order is created. $0.03 USDC, price before any tax that may apply. Free preview at /api/x402/woo-ucp-readiness-preview. Not charged if the main page fetch fails or is not HTML.",
  params: { url: { description: "Public http(s) URL of a WooCommerce store or product page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://woocommerce.com/" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      findings: { type: "array" },
      issues: { type: "array" },
    },
    required: ["url", "score", "verdict", "findings", "issues"],
  },
  outputExample: {
    url: "https://example.com/product/widget/",
    score: 72,
    verdict: "fail",
    is_product_page: true,
    findings: [
      { id: "https", status: "pass", severity: "high", evidence: "https://example.com/product/widget/", detail: "final URL is https, required for the UCP connection URL" },
      { id: "ucp_profile", status: "gap", severity: "high", evidence: "https://example.com/.well-known/ucp", detail: "/.well-known/ucp returned 404; AI shopping is off, the store is below WooCommerce 11.4, or coming-soon mode hides it" },
      { id: "payments_visible", status: "unable_to_check", severity: "medium", evidence: null, detail: "no payment method named on this page; the enabled gateway lives in admin and checkout, so this is not scored clean or failing" },
    ],
    issues: [{ id: "ucp_profile", severity: "high", detail: "/.well-known/ucp returned 404; AI shopping is off, the store is below WooCommerce 11.4, or coming-soon mode hides it" }],
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const origin = new URL(page.final_url).origin;
    const [ucp, wpSitemap] = await Promise.all([
      fetchSameOriginDoc(origin, "/.well-known/ucp", deps),
      fetchSameOriginDoc(origin, "/wp-sitemap.xml", deps),
    ]);
    const sitemap = wpSitemap.ok ? wpSitemap : await fetchSameOriginDoc(origin, "/sitemap.xml", deps);
    const audit = auditWooUcpHtml(page.html, page.final_url, { ucp, sitemap });
    return { ok: true, result: { url, final_url: page.final_url, http_status: page.http_status, ...audit, checked_at: new Date().toISOString(), disclaimer: DISCLAIMER } };
  },
};
