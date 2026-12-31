// SEO Dream Customer top-3 pages: canonical, schema, claims discipline.
// Run: node tests-x402/test-seo-top3-20261231.mjs
import { readFileSync } from "node:fs";

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

const slugs = ["x402-endpoint-not-getting-paid", "agent-paid-no-response", "x402-delivery-receipt"];
const sitemap = readFileSync("public/sitemap.xml", "utf8");
const titles = new Set();
for (const slug of slugs) {
  const html = readFileSync(`public/${slug}.html`, "utf8");
  const title = (html.match(/<title>([^<]+)<\/title>/) || [])[1];
  titles.add(title);
  ok(html.includes(`<link rel="canonical" href="https://sipiteno.com/${slug}">`), `${slug} canonical self`);
  ok(/<meta name="description" content="[^"]{50,}">/.test(html), `${slug} meta description`);
  ok(html.includes('"@type": "FAQPage"') || html.includes('"@type":"FAQPage"'), `${slug} FAQ schema`);
  ok(html.includes("Questions"), `${slug} FAQ visible`);
  ok(!html.includes("—"), `${slug} no em dash`);
  ok(!/may return a signed receipt/i.test(html), `${slug} no signed-receipt live claim`);
  ok(/spec only/i.test(html), `${slug} signed receipts spec only`);
  ok(html.includes("$149") && html.includes("$750"), `${slug} paid ladder present`);
  ok(sitemap.includes(`<loc>https://sipiteno.com/${slug}</loc>`), `${slug} in sitemap`);
}
ok(titles.size === 3, "titles unique");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
