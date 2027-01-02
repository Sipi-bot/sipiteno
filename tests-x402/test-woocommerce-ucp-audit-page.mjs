// Covers the pre-launch state of PR #165. Update the placeholder assertions when Maryan approves a WooCommerce Stripe link.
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

assert.match(visible, /<meta name="robots" content="noindex,nofollow">/);
const ld = [...visible.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const product = ld.find(x => x["@type"] === "Product");
assert.ok(product);
assert.equal(product.offers, undefined);
assert.ok(!JSON.stringify(ld).includes('"Offer"'));
assert.doesNotMatch(visible, /buy\.stripe\.com|href=["'](?:https?:\/\/(?:www\.)?sipiteno\.com)?\/checkout\//);
const ctas = [...visible.matchAll(/<a\b[^>]*class="cta"[^>]*>/g)].map(m => m[0]);
assert.equal(ctas.length, 1);
assert.match(ctas[0], /href="mailto:sales@sipiteno\.com\?subject=/);
assert.match(visible, /Online checkout for the WooCommerce audit is not open yet/);
const sitemap = readFileSync(new URL(`../${root}/sitemap.xml`, import.meta.url), "utf8");
assert.ok(!sitemap.includes("/woocommerce-agent-ready"));
console.log(`WooCommerce UCP audit page (${root}): all checks passed`);
