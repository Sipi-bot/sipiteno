import assert from "node:assert/strict";
import { promotedPlacementFitTool as t } from "../api/_lib/x402tools/x402-promoted-placement-fit.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-promoted-placement-fit", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-promoted-placement-fit"), "desc opens with slug");

ok(!t.validate({ title: "x" }).ok, "missing description rejected");
ok(!t.validate({ description: "x" }).ok, "missing title rejected");
ok(t.validate({ title: "x402 quote check", description: "long enough description that exceeds one hundred twenty characters easily for the test to pass fine", tags: "a,b,c", category: "buyer-trust" }).value.tags.length === 3, "tags parsed");

const GOOD = { title: "x402 quote stability check", description: "Verify your x402 402 quote holds across probes: catch payto_changed, price_discrimination and duplicate flags before buyer harnesses do and fix them first.", tags: "x402,security,apis", category: "buyer-trust" };
let r = await t.run(t.validate(GOOD).value);
ok(r.result.score === 100 && r.result.promoted_ready === true, "good listing 100, got " + r.result.score);
ok(r.result.keyword_breadth === 4, "breadth 4, got " + r.result.keyword_breadth);
ok(r.result.fixes.length === 0, "no fixes");

// bad listing: noise words, short desc, no tags
const BAD = { title: "best amazing ultimate tool", description: "short", tags: "", category: "" };
let r2 = await t.run(t.validate(BAD).value);
ok(r2.result.score === 0, "bad listing 0, got " + r2.result.score);
ok(r2.result.title_clean === false && /best/.test(r2.result.checks[1].detail), "noise detected");
ok(r2.result.keyword_breadth === 1, "breadth 1 (tool), got " + r2.result.keyword_breadth);
ok(r2.result.fixes.length === 5, "5 fixes, got " + r2.result.fixes.length);
ok(r2.result.promoted_ready === false, "not promoted ready");

// mid listing: clean title but long desc > 500
let r3 = await t.run(t.validate({ title: "invoice dispute resolver", description: "x".repeat(520), tags: "a,b,c,d" }).value);
ok(r3.result.checks.find(c => c.check === "description_depth").pass === false, "long desc fails depth");
ok(r3.result.fixes.some(f => /Shorten/.test(f)), "shorten fix present");
ok(r3.result.score === 60, "score 60 (3/5 pass), got " + r3.result.score);

// 80 threshold: 4/5 checks pass -> 80 -> promoted_ready
let r4 = await t.run(t.validate({ title: "sla uptime prober", description: GOOD.description, tags: "a,b,c" }).value);
ok(r4.result.score === 80 && r4.result.promoted_ready === true, "80 = promoted ready, got " + r4.result.score);

ok(t.exampleQuery.title === "x402 quote stability check", "exampleQuery");
ok(t.outputExample.checks.length === 5, "outputExample shape");

console.log("ALL-12-PASS");
