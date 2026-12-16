import assert from "node:assert/strict";
import { priceIntelTool as t } from "../api/_lib/x402tools/x402-price-intel.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };
const mk = (cat, p) => ({ price_usd: p, category: cat });
const ENTRIES = [
  mk("trust", 0.001), mk("trust", 0.002), mk("trust", 0.002), mk("trust", 0.003),
  mk("trust", 0.003), mk("trust", 0.004), mk("trust", 0.005), mk("trust", 0.05),
  mk("pricing-tools", 0.01),
];
const ctx = { entries: ENTRIES };

ok(t.slug === "x402-price-intel", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-price-intel"), "desc opens with slug");

ok(!t.validate({}).ok, "missing category rejected");
ok(!t.validate({ category: "trust", price_usd: "-1" }).ok, "negative price rejected");
ok(!t.validate({ category: "trust", price_usd: "abc" }).ok, "nan price rejected");
ok(t.validate({ category: "Trust" }).value.category === "trust", "category normalized");

let r = await t.run({ category: "trust", price: 0.003 }, ctx);
ok(r.result.catalog_n === 8, "category filtered: 8, got " + r.result.catalog_n);
ok(r.result.median_usd === 0.003, "median 0.003, got " + r.result.median_usd);
ok(r.result.min_usd === 0.001 && r.result.max_usd === 0.05, "min/max");
ok(r.result.your_percentile === 38, "percentile 38, got " + r.result.your_percentile);
ok(r.result.verdict === "in_band", "in_band");
ok(r.result.suggested_band.includes("0.002"), "band format");

let r2 = await t.run({ category: "trust", price: 0.05 }, ctx);
ok(r2.result.verdict === "overpriced", "overpriced flagged");

let r3 = await t.run({ category: "trust", price: 0.0005 }, ctx);
ok(r3.result.verdict === "underpriced", "underpriced flagged");

let r4 = await t.run({ category: "nope" }, ctx);
ok(r4.result.matched_whole_catalog === true && r4.result.catalog_n === 0, "unknown category honest fallback");
ok(r4.result.verdict === "category_unknown", "category_unknown");

// remote fallback path works when no entries injected
const fetchMock = async (url) => {
  if (!String(url).includes("sipiteno.com")) throw new Error("wrong url");
  return new Response(JSON.stringify({ entries: ENTRIES }), { status: 200 });
};
let r5 = await t.run({ category: "trust", price: 0.003 }, { fetch: fetchMock, cwd: "/nonexistent-cwd-for-test" });
ok(r5.result.catalog_n === 8 && r5.result.median_usd === 0.003, "remote fallback works");
ok(!("notes" in r5.result), "clean success: local snapshot absence is silent (fail-safe)");

const dead = async () => { throw new Error("down"); };
let r6 = await t.run({ category: "trust" }, { fetch: dead, cwd: "/nonexistent-cwd-for-test" });
ok(r6.ok === true && r6.result.catalog_n === 0 && r6.result.notes.length === 1 && r6.result.notes[0] === "snapshot fetch failed", "no data -> honest zeros + single fetch-failed note");

ok(t.exampleQuery.category === "pricing-tools", "exampleQuery");
console.log("ALL-15-PASS");
