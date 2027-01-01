// Agentic health audit for AI Agent Store Check (WooCommerce 11.4 checklist mirror).
// Reads only public documents of one store: the homepage, one product page, /.well-known/ucp,
// /llms.txt, the sitemap and robots.txt. Never creates a cart, never logs in, never places an order.
// UCP businesses publish their profile at /.well-known/ucp (https://ucp.dev/specification/overview/).
// Anything not proven from public evidence is "unable_to_check", never pass and never gap.
import { fetchPublicHtml } from "./x402tools/html-audit-fetch.mjs";
import { assertPublicHost, parsePublicUrl } from "./x402tools/net.mjs";
import { UA } from "./x402tools/common.mjs";

const DOC_TIMEOUT_MS = 5000;
const MAX_DOC_BYTES = 1024 * 1024;

export const AGENTIC_HEALTH_DISCLAIMER =
  "Automated read of public pages only: the homepage, one product page, /.well-known/ucp, /llms.txt, the sitemap and robots.txt. Admin settings, checkout completion and the full catalogue are not publicly observable, so unproven items are unable_to_check. Mirrors the public WooCommerce 11.4 agentic health checklist items; it is not WooCommerce's own checklist and not a compliance verdict.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function jsonLdNodes(html) {
  const blocks = [];
  let invalid = 0;
  for (const m of String(html || "").matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { blocks.push(JSON.parse(m[1].trim())); } catch { invalid += 1; }
  }
  const nodes = [];
  const walk = (v, depth = 0) => {
    if (depth > 6) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (v && typeof v === "object") {
      nodes.push(v);
      for (const k of ["@graph", "mainEntity", "itemListElement", "item"]) if (v[k]) walk(v[k], depth + 1);
    }
  };
  blocks.forEach((b) => walk(b));
  return { nodes, invalid, count: blocks.length };
}

function typesOf(n) {
  const t = n && n["@type"];
  return (Array.isArray(t) ? t : [t]).filter(Boolean).map(String);
}

function isProductNode(n) {
  return typesOf(n).some((t) => /^(Product|ProductGroup|IndividualProduct)$/i.test(t));
}

function anchorsOf(html) {
  return [...String(html || "").matchAll(/<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: m[1], label: stripTags(m[2]) }));
}

function firstOffer(product) {
  if (!product) return null;
  let o = product.offers;
  if (Array.isArray(o)) o = o[0];
  if (o && typeof o === "object" && Array.isArray(o.offers) && o.offers.length && o.price == null && o.lowPrice == null) o = o.offers[0];
  return o && typeof o === "object" ? o : null;
}

function imageOf(v) {
  if (!v) return null;
  if (Array.isArray(v)) return imageOf(v[0]);
  if (typeof v === "object") return v.url || v.contentUrl || null;
  return String(v);
}

// Same-site document fetch with the SSRF guard on every hop. Redirects may stay on the
// same host or move between the bare domain and www; anything else is refused.
export async function fetchStoreDoc(origin, pathOrUrl, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const lookup = deps.lookup;
  const base = new URL(origin);
  const sameSite = (u) => u.hostname === base.hostname || u.hostname === "www." + base.hostname || "www." + u.hostname === base.hostname;
  try {
    let url = new URL(pathOrUrl, origin).toString();
    for (let hop = 0; hop < 3; hop += 1) {
      const p = parsePublicUrl(url);
      if (!p.ok) return { ok: false, status: 0, error: p.error, final_url: url };
      if (!sameSite(p.url)) return { ok: false, status: 0, error: "cross_origin_redirect", final_url: url };
      let okHost;
      try { okHost = await assertPublicHost(p.url.hostname, lookup); } catch { return { ok: false, status: 0, error: "dns_failed", final_url: url }; }
      if (!okHost) return { ok: false, status: 0, error: "host_not_allowed", final_url: url };
      const r = await fetchImpl(p.url.toString(), {
        headers: { "User-Agent": UA, Accept: "application/json,text/plain,application/xml,text/xml,*/*;q=0.5" },
        redirect: "manual",
        signal: AbortSignal.timeout(deps.timeoutMs || DOC_TIMEOUT_MS),
      });
      if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.get("location")) {
        url = new URL(r.headers.get("location"), p.url).toString();
        continue;
      }
      const text = (await r.text()).slice(0, MAX_DOC_BYTES);
      return { ok: r.status >= 200 && r.status < 300, status: r.status, text, content_type: String(r.headers.get("content-type") || ""), final_url: p.url.toString() };
    }
    return { ok: false, status: 0, error: "too_many_redirects", final_url: url };
  } catch (e) {
    const name = String((e && e.name) || "");
    const msg = String((e && e.message) || e || "fetch_failed");
    return { ok: false, status: 0, error: name === "TimeoutError" || /timeout|abort/i.test(msg) ? "timeout" : msg.slice(0, 80) };
  }
}

function looksLikeHtmlDoc(doc) {
  if (/text\/html/i.test(doc.content_type || "")) return true;
  return /^\s*(<!doctype html|<html)/i.test(String(doc.text || "").slice(0, 300));
}

function findProductLinks(html, origin) {
  const out = [];
  const baseHost = new URL(origin).hostname.replace(/^www\./, "");
  for (const a of anchorsOf(html)) {
    let u;
    try { u = new URL(a.href, origin); } catch { continue; }
    if (u.hostname.replace(/^www\./, "") !== baseHost) continue;
    if (/\/(product|products)\/[^/?#]+\/?$/i.test(u.pathname)) {
      u.hash = "";
      const s = u.toString();
      if (!out.includes(s)) out.push(s);
    }
  }
  return out;
}

function sitemapLocs(xml) {
  return [...String(xml || "").matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
}

const SEV_RANK = { high: 0, medium: 1, low: 2 };

export function buildAgenticHealth({ home, docs, product }) {
  const findings = [];
  const add = (id, status, severity, evidence, detail, fix) => findings.push({ id, status, severity, evidence: evidence || null, detail, ...(fix ? { fix } : {}) });

  const homeHtml = home && home.ok ? String(home.html || "") : "";
  const prodHtml = product && product.ok ? String(product.html || "") : "";
  const combined = homeHtml + "\n" + prodHtml;

  const wooMarkers = [];
  if (/wp-content\/plugins\/woocommerce/i.test(combined)) wooMarkers.push("wp-content/plugins/woocommerce assets");
  if (/<meta[^>]+generator[^>]+WooCommerce/i.test(combined)) wooMarkers.push("generator meta WooCommerce");
  if (/\bwoocommerce-(?:page|js|product|Price|loop)/i.test(combined) || /\bwc-block-[a-z-]+/i.test(combined)) wooMarkers.push("woocommerce/wc-block CSS classes");
  const wpMarker = /\bwp-content\/(?:themes|uploads|plugins)\//i.test(combined);
  const wooStrong = wooMarkers.some((m) => m !== "woocommerce/wc-block CSS classes") || Boolean(docs.storeApiProduct);
  const shopify = /cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i.test(combined);
  const platform = wooStrong ? "woocommerce" : shopify ? "shopify" : wpMarker ? "wordpress" : "unknown";

  const finalUrl = (home && home.ok && home.final_url) || "";
  const https = /^https:\/\//i.test(finalUrl);
  add("https", https ? "pass" : "gap", "high", finalUrl || null,
    https ? "the store is served over HTTPS" : "the store is not served over HTTPS; AI shopping connections require a secure URL",
    https ? null : "Install a TLS certificate and redirect all http:// traffic to https://.");

  add("woocommerce_detected", wooStrong ? "pass" : "info", "low", wooMarkers.join(", ") || null,
    wooStrong ? "WooCommerce markers found in the served pages" : `no WooCommerce markers found (platform guess: ${platform}); WooCommerce-specific notes are read with care`);

  const pages = [];
  if (product && product.ok) pages.push({ url: product.final_url, html: prodHtml });
  if (home && home.ok) pages.push({ url: home.final_url, html: homeHtml });
  let ldInvalid = 0, ldCount = 0;
  const ldTypes = new Set();
  let productNode = null, productLdHtml = null, productPageUrl = null;
  for (const pg of pages) {
    const { nodes, invalid, count } = jsonLdNodes(pg.html);
    ldInvalid += invalid; ldCount += count;
    nodes.forEach((n) => typesOf(n).forEach((t) => ldTypes.add(t)));
    if (!productNode) {
      const pn = nodes.find(isProductNode);
      if (pn) { productNode = pn; productLdHtml = pg.html; productPageUrl = pg.url; }
    }
  }
  const sampledUrl = product && product.ok ? product.final_url : null;
  const bodyClass = (prodHtml.match(/<body[^>]*class\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
  const sampledIsProduct = Boolean(productNode) || /\bsingle-product\b|\bproduct-type-/i.test(bodyClass);
  const offer = firstOffer(productNode);
  const sampleHtml = productLdHtml || prodHtml;

  const productItem = (id, status, severity, evidence, detail, fix) => {
    if (!sampledIsProduct) add(id, "unable_to_check", severity, sampledUrl, "no product page could be sampled, so this item is not scored");
    else add(id, status, severity, evidence, detail, status === "gap" ? fix : null);
  };

  const spec = offer && offer.priceSpecification ? (Array.isArray(offer.priceSpecification) ? offer.priceSpecification[0] : offer.priceSpecification) : null;
  const ldPrice = offer ? (offer.price ?? offer.lowPrice ?? (spec && spec.price)) : null;
  const hasLdPrice = ldPrice != null && ldPrice !== "";
  const priceMarkup = sampleHtml.match(/woocommerce-Price-amount[^>]*>[\s\S]{0,160}?(\d[\d.,]*)/i)
    || sampleHtml.match(/property\s*=\s*["'](?:product:)?price:amount["'][^>]*content\s*=\s*["']([\d.,]+)/i);
  if (hasLdPrice) productItem("product_price", "pass", "high", `JSON-LD offers price ${ldPrice}${offer.priceCurrency ? " " + offer.priceCurrency : ""}`, "price is in Product structured data");
  else if (priceMarkup) productItem("product_price", "gap", "high", "price markup " + priceMarkup[1], "price is visible in page markup but missing from Product structured data; agents and channels read structured data first", "Add offers.price and offers.priceCurrency to the Product JSON-LD.");
  else productItem("product_price", "gap", "high", null, "no price found in Product structured data or price markup on the sampled product", "Give every product a price and make sure Product JSON-LD includes offers.price and offers.priceCurrency.");

  const ldImage = imageOf(productNode && productNode.image);
  const ogImage = sampleHtml.match(/property\s*=\s*["']og:image["'][^>]*content\s*=\s*["']([^"']+)["']/i) || sampleHtml.match(/content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']og:image["']/i);
  const gallery = /wp-post-image|woocommerce-product-gallery__image/i.test(sampleHtml);
  if (ldImage) productItem("product_image", "pass", "high", "JSON-LD image " + String(ldImage).slice(0, 160), "product image is in Product structured data");
  else if (ogImage || gallery) productItem("product_image", "gap", "medium", ogImage ? "og:image " + ogImage[1].slice(0, 160) : "product gallery markup", "product image is on the page but not in Product structured data", "Include the product image in Product JSON-LD image.");
  else productItem("product_image", "gap", "high", null, "no product image found in structured data, og:image or gallery markup", "Add at least one clear product image and include it in Product JSON-LD image.");

  const brandNode = productNode && productNode.brand;
  const brandName = brandNode ? (typeof brandNode === "string" ? brandNode : Array.isArray(brandNode) ? (brandNode[0] && (brandNode[0].name || brandNode[0])) : brandNode.name) : null;
  const brandLink = anchorsOf(sampleHtml).find((a) => /\/brand\/|pa_brand|product[-_]brand|\/marka\//i.test(a.href));
  productItem("product_brand", brandName || brandLink ? "pass" : "gap", "medium",
    brandName ? "JSON-LD brand " + String(brandName).slice(0, 80) : brandLink ? brandLink.href.slice(0, 160) : null,
    brandName || brandLink ? "brand is declared on the sampled product" : "no brand in Product structured data or a brand link on the sampled product",
    "Set the product brand so Product JSON-LD carries brand.");

  const gtinRaw = productNode && (productNode.gtin13 || productNode.gtin12 || productNode.gtin8 || productNode.gtin14 || productNode.gtin);
  const gtin = gtinRaw ? String(gtinRaw).replace(/\D/g, "") : "";
  const mpn = productNode && productNode.mpn ? String(productNode.mpn) : null;
  const gtinOk = [8, 12, 13, 14].includes(gtin.length);
  if (gtinOk) productItem("product_gtin_mpn", "pass", "medium", "GTIN " + gtin, "GTIN present with a valid length; whether it matches the physical product cannot be proven publicly");
  else if (mpn) productItem("product_gtin_mpn", "pass", "medium", "MPN " + mpn.slice(0, 60), "MPN present; a GTIN is still preferred where the product has one");
  else productItem("product_gtin_mpn", "gap", "medium", gtinRaw ? "GTIN " + String(gtinRaw).slice(0, 40) : null,
    gtinRaw ? `GTIN "${String(gtinRaw).slice(0, 40)}" is not 8, 12, 13 or 14 digits, and no MPN is present` : "no GTIN or MPN in Product structured data on the sampled product",
    "Add the correct GTIN, or the MPN (a WooCommerce 11.4 product field), to the product; never invent one.");

  if (ldInvalid > 0) add("structured_data", "gap", "medium", `${ldInvalid} invalid JSON-LD block(s) of ${ldCount}`, "at least one JSON-LD block does not parse, so agents reading it get nothing from that block", "Fix the invalid JSON-LD (check it with a structured data tester).");
  else if (productNode) add("structured_data", "pass", "medium", "JSON-LD types: " + [...ldTypes].join(", ").slice(0, 200), "Product structured data present and parseable");
  else if (ldCount > 0 && sampledIsProduct) add("structured_data", "gap", "medium", "JSON-LD types: " + [...ldTypes].join(", ").slice(0, 200), "JSON-LD is present but has no Product node on the sampled product page", "Output Product JSON-LD on product pages (WooCommerce does this by default; check SEO plugins that replace it).");
  else if (ldCount > 0) add("structured_data", "unable_to_check", "medium", "JSON-LD types: " + [...ldTypes].join(", ").slice(0, 200), "JSON-LD present but no product page was sampled, so Product markup is not scored");
  else add("structured_data", "gap", "medium", null, "no JSON-LD structured data on the sampled pages", "Enable structured data output (WooCommerce core or an SEO plugin).");

  const text = stripTags(combined);
  const payHit = text.match(/\b(?:visa|mastercard|amex|american express|paypal|stripe|apple pay|google pay|klarna|woocommerce payments|bancontact|przelewy24|blik)\b/i)
    || combined.match(/(?:visa|mastercard|paypal|stripe|apple-?pay|google-?pay|klarna)[^"'\s]*\.(?:png|svg|webp|jpg)/i);
  if (payHit) add("payments_visible", "pass", "low", String(payHit[0]).slice(0, 80), "a payment method is named on the public pages; whether checkout completes cannot be proven without an order");
  else add("payments_visible", "unable_to_check", "medium", null, "no payment method named on the public pages; enabled gateways live in admin and checkout, so this is not scored");

  const llms = docs.llms;
  const llmsIsText = Boolean(llms && llms.ok && !looksLikeHtmlDoc(llms) && String(llms.text || "").trim());
  const llmsText = llmsIsText ? String(llms.text || "") : "";
  const anchors = [...anchorsOf(homeHtml), ...anchorsOf(prodHtml)];
  const policyDefs = {
    returns: /refund|returns?|retour|widerruf|ruckgabe/i,
    privacy: /privacy|datenschutz|privacidad/i,
    terms: /terms|conditions|agb|\btos\b/i,
    shipping: /shipping|delivery|versand|livraison/i,
  };
  const policyFound = {};
  const hrefOf = (h) => String(h || "").split("?")[0].split("#")[0];
  for (const [k, re] of Object.entries(policyDefs)) {
    const a = anchors.find((x) => re.test(hrefOf(x.href)) || re.test(x.label));
    if (a) policyFound[k] = a.href.slice(0, 160);
    else {
      const m = llmsText.match(new RegExp("https?://[^\\s)\\]]*(?:" + re.source + ")[^\\s)\\]]*", "i"));
      if (m) policyFound[k] = m[0].slice(0, 160) + " (in llms.txt)";
    }
  }
  const missingPolicies = Object.keys(policyDefs).filter((k) => !policyFound[k]);
  add("policy_pages", missingPolicies.length ? "gap" : "pass", missingPolicies.some((k) => k !== "shipping") ? "high" : "medium",
    Object.entries(policyFound).map(([k, v]) => `${k}: ${v}`).join(" | ").slice(0, 400) || null,
    missingPolicies.length ? `no ${missingPolicies.join(", ")} policy link found on the homepage, sampled product page or llms.txt` : "returns, privacy, terms and shipping policy links found",
    missingPolicies.length ? `Publish and link the ${missingPolicies.join(", ")} page(s) from the footer, and list them in llms.txt.` : null);

  const sm = docs.sitemap;
  if (sm && sm.ok && /<(?:sitemapindex|urlset)[\s>]/i.test(sm.text || "")) add("sitemap", "pass", "medium", sm.final_url, "sitemap served and parseable");
  else if (!sm || sm.status === 0) add("sitemap", "unable_to_check", "medium", sm && sm.final_url, `sitemap could not be fetched${sm && sm.error ? " (" + sm.error + ")" : ""}; not scored`);
  else if ([404, 410].includes(sm.status) || (sm.ok && looksLikeHtmlDoc(sm))) add("sitemap", "gap", "medium", sm.final_url || null, "no parseable sitemap found at /wp-sitemap.xml, /sitemap_index.xml, /sitemap.xml or the robots.txt Sitemap line", "Enable a sitemap (WordPress core /wp-sitemap.xml or an SEO plugin) and list it in robots.txt.");
  else add("sitemap", "unable_to_check", "medium", sm.final_url || null, `sitemap returned status ${sm.status}; not scored`);

  const ucp = docs.ucp;
  let ucpServices = null;
  if (ucp && ucp.ok && !looksLikeHtmlDoc(ucp)) {
    let parsed = null;
    try { parsed = JSON.parse(ucp.text || ""); } catch { parsed = null; }
    const version = parsed && ((parsed.ucp && parsed.ucp.version) || parsed.version);
    const services = parsed && (parsed.services || (parsed.ucp && parsed.ucp.services));
    const caps = parsed && ((parsed.ucp && parsed.ucp.capabilities) || parsed.capabilities);
    if (services && typeof services === "object") ucpServices = Object.keys(services).slice(0, 10);
    if (parsed && (version || services || caps)) {
      add("ucp_profile", "pass", "high", `${ucp.final_url}${version ? " version " + version : ""}${ucpServices ? " services " + ucpServices.join(",") : ""}`.slice(0, 240), "UCP profile served at /.well-known/ucp");
    } else {
      add("ucp_profile", "gap", "high", ucp.final_url, "/.well-known/ucp answered but is not a UCP profile JSON with a version or services", "Serve a valid UCP profile at /.well-known/ucp (WooCommerce 11.4: WooCommerce > Settings > AI tools > AI shopping).");
    }
  } else if (ucp && (ucp.ok || [404, 410].includes(ucp.status))) {
    add("ucp_profile", "gap", "high", ucp.final_url || null, ucp.ok ? "/.well-known/ucp returned an HTML page, not a UCP profile" : `/.well-known/ucp returned ${ucp.status}; AI shopping may be off, the store may be below WooCommerce 11.4, or coming-soon mode may hide it`, "Turn on AI shopping in WooCommerce 11.4 (WooCommerce > Settings > AI tools) so /.well-known/ucp serves the UCP profile.");
  } else add("ucp_profile", "unable_to_check", "high", ucp && ucp.final_url, `UCP profile fetch returned ${ucp ? (ucp.status || ucp.error || "error") : "nothing"}; not scored`);

  if (llmsIsText) {
    const links = (llmsText.match(/https?:\/\/[^\s)>"]+/g) || []).length;
    const mentions = ["cart", "checkout", "shop", "product", "polic"].filter((w) => llmsText.toLowerCase().includes(w));
    const thin = llmsText.trim().length < 80 || links === 0;
    add("llms_txt", thin ? "gap" : "pass", "medium", `${llms.final_url} ${llmsText.trim().length} chars, ${links} links`,
      thin ? "llms.txt exists but is thin (under 80 characters or no links), so it gives agents little guidance" : `llms.txt served with ${links} links${mentions.length ? "; mentions " + mentions.join(", ") : ""}`,
      thin ? "Expand llms.txt: a short store summary plus links to the shop, product categories, cart, checkout and policy pages (WooCommerce 11.4 can generate one)." : null);
  } else if (llms && (llms.ok || [404, 410].includes(llms.status))) {
    add("llms_txt", "gap", "low", llms.final_url || null, llms.ok ? "/llms.txt returned an HTML page or is empty, not an llms.txt guide" : `/llms.txt returned ${llms.status}`, "Publish /llms.txt guiding agents to the shop, cart, checkout and policies (WooCommerce 11.4 can generate it from the AI shopping screen).");
  } else add("llms_txt", "unable_to_check", "low", llms && llms.final_url, `llms.txt fetch returned ${llms ? (llms.status || llms.error || "error") : "nothing"}; not scored`);

  const weight = { high: 3, medium: 2, low: 1 };
  let earned = 0, possible = 0;
  for (const f of findings) {
    if (f.status !== "pass" && f.status !== "gap") continue;
    possible += weight[f.severity] || 1;
    if (f.status === "pass") earned += weight[f.severity] || 1;
  }
  const score = possible ? Math.round((100 * earned) / possible) : null;
  const gaps = findings.filter((f) => f.status === "gap").sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity]);
  const prioritized_fixes = gaps.map((f, i) => ({ priority: i + 1, id: f.id, severity: f.severity, problem: f.detail, fix: f.fix || null }));
  const label = score == null ? "Not scored" : gaps.some((g) => g.severity === "high") ? "Not ready for AI shoppers: high-priority gaps" : gaps.length ? "Partly ready: medium or low gaps" : "Ready on the publicly visible checklist items";
  return {
    checklist: "WooCommerce 11.4 agentic health checklist (public items)",
    platform_detected: platform,
    woocommerce_detected: wooStrong,
    sampled_product_url: sampledUrl || productPageUrl,
    sampled_product_is_product_page: sampledIsProduct,
    score,
    verdict_label: label,
    findings,
    prioritized_fixes,
    disclaimer: AGENTIC_HEALTH_DISCLAIMER,
  };
}

const isMap = (s) => Boolean(s && s.ok && /<(?:sitemapindex|urlset)[\s>]/i.test(s.text || ""));

// Runs the public audit for a bare domain. reachable=false means the store homepage
// could not be read, so the caller must not charge on the strength of this audit.
export async function runAgenticHealth(domain, deps = {}) {
  const host = String(domain || "").trim().toLowerCase();
  const lookupOpt = deps.lookup ? { lookup: deps.lookup } : {};
  let home = await fetchPublicHtml("https://" + host + "/", { ...deps, ...lookupOpt, timeoutMs: 6000 });
  if (!home.ok && home.status !== 400 && !host.startsWith("www.")) {
    const alt = await fetchPublicHtml("https://www." + host + "/", { ...deps, ...lookupOpt, timeoutMs: 6000 });
    if (alt.ok) home = alt;
  }
  if (!home.ok) return { reachable: false, error: home.error || "unreachable", http_status: home.status || null };
  const homeHtml0 = String(home.html || "");
  if (/cdn-cgi\/styles\/cf\.errors|cf-error-details/i.test(homeHtml0) || (homeHtml0.length < 800 && /window\.location(?:\.href)?\s*=\s*["']\/lander/i.test(homeHtml0))) {
    return { reachable: false, error: "store_page_not_served", http_status: home.http_status || null };
  }
  const origin = new URL(home.final_url).origin;
  const d = { ...deps, ...lookupOpt };
  const [ucp, llms, robots, wpSitemap] = await Promise.all([
    fetchStoreDoc(origin, "/.well-known/ucp", d),
    fetchStoreDoc(origin, "/llms.txt", d),
    fetchStoreDoc(origin, "/robots.txt", d),
    fetchStoreDoc(origin, "/wp-sitemap.xml", d),
  ]);
  let sitemap = wpSitemap;
  if (!isMap(sitemap)) {
    const idx = await fetchStoreDoc(origin, "/sitemap_index.xml", d);
    if (isMap(idx)) sitemap = idx;
    else {
      const plain = await fetchStoreDoc(origin, "/sitemap.xml", d);
      if (isMap(plain)) sitemap = plain;
      else {
        let fromRobots = null;
        if (robots.ok) {
          const m = String(robots.text || "").match(/^\s*sitemap:\s*(\S+)/im);
          if (m) fromRobots = await fetchStoreDoc(origin, m[1], d);
        }
        if (isMap(fromRobots)) sitemap = fromRobots;
        else if (wpSitemap.status === 404 && idx.status === 404 && plain.status === 404) sitemap = plain;
        else sitemap = [plain, idx, wpSitemap, fromRobots].find((s) => s && s.status && s.status !== 404) || plain;
      }
    }
  }
  let storeApiProduct = false;
  let productUrl = findProductLinks(home.html, origin)[0] || null;
  if (!productUrl) {
    const api = await fetchStoreDoc(origin, "/wp-json/wc/store/v1/products?per_page=1", d);
    if (api.ok) {
      try {
        const arr = JSON.parse(api.text || "");
        if (Array.isArray(arr) && arr[0] && arr[0].permalink) {
          productUrl = String(arr[0].permalink);
          storeApiProduct = true;
        }
      } catch { /* not the Store API */ }
    }
  }
  if (!productUrl && isMap(sitemap)) {
    const locs = sitemapLocs(sitemap.text);
    productUrl = locs.find((l) => /\/products?\/[^/?#]+\/?$/i.test(l)) || null;
    if (!productUrl) {
      const child = locs.find((l) => /product[^/]*\.xml/i.test(l) && !/cat|tag|brand/i.test(l));
      if (child) {
        const c = await fetchStoreDoc(origin, child, d);
        if (c.ok) {
          const cl = sitemapLocs(c.text);
          productUrl = cl.find((l) => /\/products?\/[^/?#]+\/?$/i.test(l)) || null;
        }
      }
    }
  }
  let product = null;
  if (productUrl) {
    try {
      const pu = new URL(productUrl);
      if (pu.hostname.replace(/^www\./, "") === new URL(origin).hostname.replace(/^www\./, "")) {
        product = await fetchPublicHtml(pu.toString(), { ...deps, ...lookupOpt, timeoutMs: 6000 });
      }
    } catch { product = null; }
  }
  const report = buildAgenticHealth({ home, docs: { ucp, llms, sitemap, robots, storeApiProduct }, product });
  return { reachable: true, report: { homepage_url: home.final_url, ...report } };
}
