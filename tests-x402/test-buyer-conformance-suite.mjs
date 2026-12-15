import assert from "node:assert/strict";
import { buyerConformanceSuiteTool as t } from "../api/_lib/x402tools/x402-buyer-conformance-suite.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-buyer-conformance-suite", "slug");
ok(t.priceAtomic === 5000 && t.priceLabel === "0.005", "price 0.005");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-buyer-conformance-suite"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "https://s.com/x", max_usd: "0" }).ok, "zero cap rejected");
const val = t.validate({ url: "https://s.com/x", category: "Trust", max_usd: "0.01" });
ok(val.value.category === "trust" && val.value.cap === 0.01, "validate normalizes");

const ENTRIES = [
  { price_usd: 0.002, category: "trust" }, { price_usd: 0.003, category: "trust" },
  { price_usd: 0.003, category: "trust" }, { price_usd: 0.004, category: "trust" },
];
const mk402 = (atomic, payTo = "0xabc") => async () => new Response(
  "x-payment-required: " + Buffer.from(JSON.stringify({ accepts: [{ maxAmountRequired: atomic, payTo }] })).toString("base64"),
  { status: 402, headers: { "x-payment-required": Buffer.from(JSON.stringify({ accepts: [{ maxAmountRequired: atomic, payTo }] })).toString("base64") } }
);
const ctx = { entries: ENTRIES, probeDelay: 0 };

// perfect seller: $0.003 (1x median), stable quotes, fast 402s -> 100/A ready
let r = await t.run({ ...val.value, max_usd: null }, { ...ctx, fetch: mk402("3000") });
ok(r.result.score === 100 && r.result.grade === "A", "perfect -> 100/A, got " + r.result.score);
ok(r.result.leaderboard_ready === true, "leaderboard_ready true");
ok(r.result.parts.length === 3, "3 parts");
ok(r.result.fixes.length === 0, "no fixes");

// overcharged seller: $0.05 -> overcharge part 20 -> weighted ~55/C, not ready
let r2 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: mk402("50000") });
ok(r2.result.parts.find(p => p.part === "overcharge").score === 20, "overcharge part scored 20");
ok(r2.result.score < 75 && r2.result.leaderboard_ready === false, "not leaderboard ready");
ok(r2.result.fixes.some(f => f.startsWith("[overcharge]")), "fixes tagged by part");

// flaky seller: every 2nd probe fails -> sla part low
let k = 0;
const flaky = async () => { k++; if (k % 2 === 0) throw new Error("down"); return mk402("3000")(); };
let r3 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: flaky });
ok(r3.result.parts.find(p => p.part === "sla").score < 100, "sla part penalized");
ok(r3.result.fixes.some(f => f.startsWith("[sla]")), "sla fixes tagged");

// unstable quotes -> stability part low
let i = 0;
const drift = async () => { i++; return mk402(i % 2 ? "3000" : "9000")(); };
let r4 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: drift });
ok(r4.result.parts.find(p => p.part === "quote_stability").score === 30, "stability part scored 30");
ok(r4.result.fixes.some(f => f.startsWith("[quote stability]")), "stability fixes tagged");

// dead endpoint -> everything 0 -> 0/F
const dead = async () => { throw new Error("down"); };
let r5 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: dead });
ok(r5.result.score === 0 && r5.result.grade === "F", "dead -> 0/F");

ok(t.exampleQuery.category === "trust", "exampleQuery");
ok(t.outputExample.parts.length === 3 && t.outputExample.grade === "C", "outputExample shape");

console.log("ALL-12-PASS");
