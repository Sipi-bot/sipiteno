// $19 Store Check page approved by Maryan on 2 Jan 2027.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const built = process.argv.includes("--dist");
const root = built ? "dist" : "public";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("../" + root + "/store-check/index.html");
const sitemap = read("../" + root + "/sitemap.xml");
const visible = html.replace(/<!--[\s\S]*?-->/g, "");
const paymentLink = "https://buy.stripe.com/9B6dR820z5peawC1by0x22V";
const refund = "If we find no material issue specific to your store, we refund your $19.";

const body = visible.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1];
assert.ok(body, "page body");
function section(id) {
  const matches = [...body.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)].filter(m =>
    m[0].slice(0, m[0].indexOf(">") + 1).includes('id="' + id + '"'));
  assert.equal(matches.length, 1, "one #" + id + " section");
  return matches[0][1];
}
const text = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const ld = [...visible.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
  .map(m => JSON.parse(m[1]));
const products = ld.filter(x => x["@type"] === "Product");
assert.equal(products.length, 1, "one Product");
assert.equal(products[0].name, "Store Check: what breaks first");
assert.deepEqual(products[0].offers, {
  "@type": "Offer",
  price: "19",
  priceCurrency: "USD",
  url: paymentLink,
  availability: "https://schema.org/InStock",
});
const offers = [];
(function collect(value) {
  if (Array.isArray(value)) return value.forEach(collect);
  if (value && typeof value === "object") {
    if (value["@type"] === "Offer" || value["@type"] === "AggregateOffer") offers.push(value);
    Object.values(value).forEach(collect);
  }
})(ld);
assert.equal(offers.length, 1, "only the $19 Offer");

const anchors = [...body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
const attr = (attrs, name) => {
  const m = attrs.match(new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
};
const purchase = anchors.filter(m =>
  (attr(m[1], "class") || "").split(/\s+/).includes("cta") ||
  /stripe\.com|\/checkout\//i.test(attr(m[1], "href") || "") ||
  /\$\s*19|check my store|buy|order|checkout/i.test(text(m[2])));
assert.equal(purchase.length, 2, "hero and final purchase CTAs");
for (const m of purchase) {
  assert.equal(attr(m[1], "href"), paymentLink, "purchase CTA link");
  assert.equal(text(m[2]), "Check my store for $19");
  const after = body.slice(m.index + m[0].length).split(/<a\b|<\/section>/i)[0];
  const next = [...after.matchAll(/<(p|div|h[1-6]|ol|ul)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map(x => text(x[2])).filter(Boolean);
  assert.ok(next[0] === refund || (next[0] === "$19 one-time for one store." && next[1] === refund),
    "refund line directly under purchase CTA");
}
assert.deepEqual([...new Set([...visible.matchAll(/https?:\/\/[^"'\s<>]*(?:stripe\.com|\/checkout\/)[^"'\s<>]*/gi)].map(m => m[0]))], [paymentLink]);
assert.doesNotMatch(body, /<(?:form|button)\b|href=["'](?:https?:\/\/(?:www\.)?sipiteno\.com)?\/checkout\//i);

const hero = section("hero");
const final = section("final-checkout");
const firstCta = hero.search(/<a\b/);
assert.ok(firstCta > 0 && text(hero.slice(0, firstCta)).includes(refund), "refund line in hero");
for (const [name, content] of [["hero", hero], ["final-checkout", final]]) {
  assert.equal([...content.matchAll(/<a\b[^>]*class="cta"[^>]*>/g)].length, 1, name + " CTA");
}
assert.ok(final.search(/<a\b/) > 0 && text(final.slice(0, final.search(/<a\b/))).includes(refund), "refund line near final checkout");
assert.match(final, /<span class="price">\$19<\/span>\s+one-time\./);

const afterCheck = section("after-your-check");
assert.match(afterCheck, /<h2[^>]*>After your check<\/h2>/);
assert.equal(text(afterCheck), "After your check After you receive your Store Check report, you can choose to go further with our €149 audit. This is optional. Start with the $19 Store Check.");
assert.doesNotMatch(afterCheck, /<a\b|<button\b|<form\b/i);
const withoutAfter = visible.replace(afterCheck, "");
assert.doesNotMatch(withoutAfter, /(?:€\s*149|149\s*€|EUR\s*149|149\s*EUR)/i);
assert.doesNotMatch(visible, /credited toward/i);

assert.doesNotMatch(visible, /—|&mdash;|&#8212;|&#x2014;/i);
assert.doesNotMatch(visible, /\b(?:prod|price|plink|acct|cus|cs_live|pi|sk_live|rk_live)_[A-Za-z0-9]+/);
assert.doesNotMatch(visible, /\bguaranteed\b|<blockquote\b|"@type"\s*:\s*"(?:Review|AggregateRating)"/i);

for (const source of [
  "https://shopify.dev/changelog/posts/public-apps-without-an-ip-allowlist-will-be-uninstalled",
  "https://help.shopify.com/en/manual/promoting-marketing/knowledge-base/managing-faqs",
  "https://shopify.dev/changelog/online-store-script-tags-deprecation",
  "https://shopify.dev/changelog/blog/app-security-updates-october-2026",
  "https://developer.woocommerce.com/2026/12/17/woocommerce-11-4-release-notes/",
  "https://developer.woocommerce.com/2026/09/29/php-8-1-requirement/",
]) assert.ok(section("dates-to-watch").includes('href="' + source + '"'), "source " + source);

assert.ok(visible.includes('<link rel="canonical" href="https://sipiteno.com/store-check">'));
assert.doesNotMatch(visible, /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*(?:noindex|nofollow)/i);
assert.equal([...sitemap.matchAll(/<loc>https:\/\/sipiteno\.com\/store-check<\/loc>/g)].length, 1, "one sitemap entry");

const vercel = JSON.parse(read("../vercel.json"));
const routes = [...(vercel.redirects || []), ...(vercel.rewrites || []), ...(vercel.routes || [])];
assert.ok(!routes.some(r => /^\/store-check(?:\/|\/index(?:\.html)?)?\/?$/.test(r.source || r.src || "")), "/store-check is a free static page");
const middleware = read("../middleware.js");
assert.ok(!/["']\/store-check/.test(middleware), "/store-check is not payment middleware");

const fullName = "Store Check: what breaks first";
assert.equal(body.split("<h1").length - 1, 1, "one H1");
assert.equal(text(hero.match(/<h1 id="hero-title">([\s\S]*?)<\/h1>/)?.[1] ?? ""), fullName);
assert.ok(visible.includes("<title>" + fullName + " | Sipiteno</title>"));
assert.ok(visible.includes('<meta property="og:title" content="' + fullName + ' | Sipiteno">'));
assert.ok(hero.includes('<p class="hero-question">Could parts of your store go silent without you noticing?</p>'));
const shortDescription = "$19 hand-done check of one Shopify or WooCommerce store, report within 24 hours. If we find no material issue specific to your store, we refund your $19.";
for (const [kind, value] of [
  ["meta", visible.match(/<meta name="description" content="([^"]*)">/)?.[1]],
  ["og", visible.match(/<meta property="og:description" content="([^"]*)">/)?.[1]],
]) {
  assert.ok(value, kind + " description");
  assert.ok([...value].length <= 160, kind + " description length");
  assert.equal(value, shortDescription, kind + " description text");
  assert.ok(value.includes(refund), kind + " description keeps refund");
}
const aiReadLink = '<p class="small">Not a store? See <a class="free" href="/ai-read-check">AI Read Check</a></p>';
assert.ok(final.includes(aiReadLink), "AI Read Check link in final section");
assert.equal([...body.matchAll(/\/ai-read-check/g)].length, 1, "one AI Read Check link");


// Cloudflare 15 January 2027 and dots copy approved by Maryan on 2 Jan 2027.
{
  const dates = section("dates-to-watch").replace(/<!--[\s\S]*?-->/g, "");
  const cloudflareBlock = '<h3>15 January 2027: Cloudflare</h3>\n<p>' + "From 15 January 2027, Cloudflare starts telling search and AI services that follow its rules about the public pages of sites on Cloudflare, unless the owner turns this off: whether each page exists, loads and has changed (not the page content). If your store is behind Cloudflare, a broken page is now something AI services can learn about." + '</p>\n<p class="small">Source: <a class="free" href="https://blog.cloudflare.com/ai-discovery/">Cloudflare, 8 Dec 2026</a></p>\n<h3>1 March 2027: Shopify</h3>';
  const shopify = dates.indexOf("<h3>15 January 2027: Shopify</h3>");
  const cloudflare = dates.indexOf(cloudflareBlock);
  assert.ok(shopify >= 0 && cloudflare > shopify, "Cloudflare block follows the Shopify 15 January block");
  assert.equal(dates.slice(shopify + 1, cloudflare).includes("<h3"), false, "Cloudflare block is directly next to Shopify 15 January");
  assert.equal(dates.split("https://blog.cloudflare.com/ai-discovery/").length - 1, 1, "one Cloudflare source");

  const report = section("what-you-get").replace(/<!--[\s\S]*?-->/g, "");
  const items = [...(report.match(/<ol>([\s\S]*?)<\/ol>/)?.[1] ?? "").matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => m[1]);
  assert.equal(items.length, 4, "four report items");
  assert.equal(items[2], "Whether ChatGPT's personal agent dots is likely to find your Shopify store's products, as far as we can see from outside.", "exact dots item in the report list");
  assert.ok(items[1].includes("AI shoppers and agentic checkout:") && items[3].includes("Evidence and next steps:"), "dots item placement");
}

console.log("Store Check page (" + root + "): all checks passed");
