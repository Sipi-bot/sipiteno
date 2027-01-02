import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

// Guards the $19 AI Read Check offer page at /ai-read-check (was a live 404 on 2 Jan 2027).
const root = new URL("../", import.meta.url);
const built = process.argv.includes("--dist");
const page = built ? "dist/ai-read-check/index.html" : "public/ai-read-check/index.html";
const buy = "https://buy.stripe.com/6oU6oG5cL4la206aM80x22r";
const pack3 = "https://buy.stripe.com/dRmbJ0bB93h6fQW07u0x22O";
const pack5 = "https://buy.stripe.com/28E00i34D5pe6gmcUg0x22P";

assert.ok(existsSync(new URL(page, root)), page + " missing: /ai-read-check would 404");
const html = readFileSync(new URL(page, root), "utf8").replace(/<!--[\s\S]*?-->/g, "");

assert.ok(html.includes('<link rel="canonical" href="https://sipiteno.com/ai-read-check">'), page + ": canonical URL");
assert.ok(!/name="robots"[^>]*noindex/i.test(html), page + ": must be indexable");
assert.ok(!/<title>404/i.test(html), page + ": must not be the 404 page");

const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m => ({
  href: m[1].match(/\shref="([^"]*)"/)?.[1],
  text: m[2].replace(/<[^>]+>/g, "").trim(),
}));
const ctas = anchors.filter(a => a.text === "Get my AI Read Check for $19" || a.text === "Order AI Read Check - $19");
assert.equal(ctas.length, 2, page + ": expected both $19 order buttons, found " + ctas.length);
for (const c of ctas) assert.equal(c.href, buy, page + ": $19 button must use the exact AI Read Check link");

const stripe = [...new Set(html.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g) || [])].sort();
assert.deepEqual(stripe, [buy, pack3, pack5].sort(), page + ": only the $19 link and the two pack links");
assert.equal(anchors.find(a => a.href === pack3)?.text, "3-site pack $49", page + ": 3-site pack link");
assert.equal(anchors.find(a => a.href === pack5)?.text, "5-site pack $75", page + ": 5-site pack link");
assert.ok(html.includes('"price":"19","priceCurrency":"USD","url":"' + buy + '"'), page + ": Offer JSON-LD uses the $19 link");

// The $471 Fix Sprint bridge is not approved for this page.
assert.ok(!/\$\s?471|Fix Sprint/i.test(html), page + ": Fix Sprint bridge must not appear");
assert.ok(!/0xe30f/i.test(html), page + ": retired wallet must not appear");

// No redirect may send /ai-read-check elsewhere.
const vercel = JSON.parse(readFileSync(new URL("vercel.json", root), "utf8"));
for (const r of vercel.redirects || []) {
  assert.ok(!/^\/ai-read-check\/?$/.test(r.source), "vercel.json redirects /ai-read-check away: " + JSON.stringify(r));
}

if (built) {
  const sitemap = readFileSync(new URL("dist/sitemap.xml", root), "utf8");
  assert.ok(sitemap.includes("<loc>https://sipiteno.com/ai-read-check</loc>"), "dist/sitemap.xml must list /ai-read-check");
}

console.log("OK: /ai-read-check page and $19 buy link checks passed" + (built ? " (dist)" : ""));
