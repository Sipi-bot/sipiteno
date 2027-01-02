// PR #165 with the WooCommerce Stripe payment link approved by Maryan.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const built = process.argv.includes("--dist");
const root = built ? "dist" : "public";
const html = readFileSync(new URL(`../${root}/woocommerce-agent-ready/index.html`, import.meta.url), "utf8");
const visible = html.replace(/<!--[\s\S]*?-->/g, "");

const original = visible.match(/<h2>What the 14-point audit covers<\/h2>\s*<ol>([\s\S]*?)<\/ol>/);
assert.ok(original, "original audit checklist");
assert.equal([...original[1].matchAll(/<li>/g)].length, 14);

const section = visible.match(/<div class="card" id="ucp-ai-shopping-agents">([\s\S]*?)<\/div>/);
assert.ok(section, "UCP section");
assert.match(section[1], /<h2>UCP \/ AI shopping agents<\/h2>/);
const items = [...section[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => m[1]);
assert.equal(items.length, 6);
const expected = [
  ["/.well-known/ucp", "HTTP 200", "without a redirect", "valid JSON"],
  ["2026-04-08", "2026-08-25"],
  ["dev.ucp.shopping.checkout", "customer account"],
  ["Price decimals", "EUR or USD", "100 times too small"],
  ["Product titles and SKUs", "whole phrase", "not in descriptions"],
  ["POST request", "/carts", "Idempotency-Key", "requires_escalation", "continue_url", "with your permission", "unpaid pending order", "No payment is made"],
];
items.forEach((item, i) => {
  assert.match(item, /we check/i);
  for (const text of expected[i]) assert.ok(item.includes(text), `check ${i + 1}: ${text}`);
});
assert.ok(section[1].includes("The next UCP release is planned for 7 January 2027 (the date can move)."));
assert.doesNotMatch(visible, /14-point read-only audit/);

const payments = visible.match(/<div class="card" id="woopayments-security">([\s\S]*?)<\/div>/);
assert.ok(payments, "WooPayments security section");
assert.match(payments[1], /<h2>WooPayments security<\/h2>/);
assert.match(payments[1], /<ol start="7">/);
assert.match(payments[1], /only with the store owner's permission/);
assert.match(payments[1], /WP admin access/);
assert.match(payments[1], /screenshots/);
const paymentItems = [...payments[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => m[1]);
assert.equal(paymentItems.length, 3);
const paymentExpected = [
  ["1.2.0 to 11.3.1", "11.3.2", "11.2.2", "11.1.2", "11.0.3", "10.9.2", "updating WooCommerce to 11.4.2 does not update WooPayments"],
  ["Users → All Users", "Administrator"],
  ["Plugins → Installed Plugins"],
];
paymentItems.forEach((item, i) => {
  assert.match(item, /we check/i);
  for (const text of paymentExpected[i]) assert.ok(item.includes(text), `check ${i + 7}: ${text}`);
});
assert.ok(payments[1].includes('href="https://developer.woocommerce.com/2026/12/31/security-update-for-woopayments-2/"'));
assert.ok(payments[1].includes("unauthorized access may leave no visible signs"));
assert.ok(payments[1].includes("the fix is to update WooPayments"));
assert.doesNotMatch(payments[1], /your store is safe|was hacked/i);

assert.doesNotMatch(visible, /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*(?:noindex|nofollow)/i);
const ld = [...visible.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const product = ld.find(x => x["@type"] === "Product");
assert.ok(product);
const paymentLink = "https://buy.stripe.com/4gM3cuax52d248e2fC0x22N";
assert.deepEqual(product.offers, {"@type":"Offer","price":"149","priceCurrency":"EUR","url":paymentLink,"availability":"https://schema.org/InStock"});
assert.match(visible, /<p class="price">EUR 149<\/p>/);
const meta = visible.match(/<meta name="description" content="([^"]*)">/)?.[1];
const og = visible.match(/<meta property="og:description" content="([^"]*)">/)?.[1];
const lead = visible.match(/<p class="lead">([\s\S]*?)<\/p>/)?.[1];
for (const [name, text] of [["meta", meta], ["og", og], ["product", product.description], ["lead", lead]]) {
  assert.ok(text, name);
  assert.match(text, /WooPayments/, name + ": WooPayments");
  assert.match(text, /(three|3) (WooPayments )?security checks/, name + ": three checks");
  assert.match(text, /only with (the )?owner('s)? permission/, name + ": permission");
}
assert.ok(meta.length <= 160, "meta description length: " + meta.length);
assert.ok(og.length <= 160, "OG description length: " + og.length);
assert.ok(section[1].includes("We treat <code>requires_escalation</code> as the normal handover only when the response says the buyer must complete payment at <code>continue_url</code>. If it asks for missing buyer details, we report that separately."));
assert.ok(!section[1].includes("We treat that status as the normal handover"));

assert.deepEqual([...new Set([...visible.matchAll(/https?:\/\/[^"'\s<>]*stripe\.com[^"'\s<>]*/gi)].map(m => m[0]))], [paymentLink]);
assert.doesNotMatch(visible, /href=["'](?:https?:\/\/(?:www\.)?sipiteno\.com)?\/checkout\//);
const ctas = [...visible.matchAll(/<a\b[^>]*class="cta"[^>]*>/g)].map(m => m[0]);
assert.equal(ctas.length, 1);
assert.equal(ctas[0], `<a class="cta" href="${paymentLink}">`);
assert.ok(!ctas.some(tag => /mailto:/i.test(tag)));
assert.doesNotMatch(visible, /Email us to book the audit/);
assert.doesNotMatch(visible, /Online checkout for the WooCommerce audit is not open yet/);
assert.ok(visible.includes("Guarantee: if we find no fixable blockers in your store's AI-agent answers, you get a full refund. No questions."));
// Store Check cross-link directly below the EUR 149 audit CTA in the price card.
{
  const crossLink = "<p id=\"audit-guarantee\"><b class=\"g\">Guarantee: if we find no fixable blockers in your store's AI-agent answers, you get a full refund. No questions.</b></p>\n<a class=\"cta\" href=\"https://buy.stripe.com/4gM3cuax52d248e2fC0x22N\">Order the audit - EUR 149</a>\n<p class=\"small\">Not sure yet? Start with the <a class=\"free\" href=\"/store-check\"><span style=\"white-space:nowrap\">$19 Store Check</span></a></p>";
  assert.ok(html.includes(crossLink), "Store Check link must be directly below the unchanged EUR 149 audit CTA");
  assert.equal(html.split('href="/store-check"').length - 1, 1, "one Store Check cross-link");
}

const sitemap = readFileSync(new URL(`../${root}/sitemap.xml`, import.meta.url), "utf8");
assert.equal([...sitemap.matchAll(/<loc>https:\/\/sipiteno\.com\/woocommerce-agent-ready<\/loc>/g)].length, 1);
console.log(`WooCommerce UCP audit page (${root}): all checks passed`);
