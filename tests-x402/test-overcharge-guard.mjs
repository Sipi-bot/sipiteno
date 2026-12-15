import assert from "node:assert/strict";
import { overchargeGuardTool as t } from "../api/_lib/x402tools/x402-overcharge-guard.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-overcharge-guard", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-overcharge-guard"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "https://s.com/x", max_usd: "-1" }).ok, "negative cap rejected");
ok(t.validate({ url: "https://s.com/x", max_usd: "0.05" }).value.cap === 0.05, "cap parsed");

const ENTRIES = [
  { price_usd: 0.002, category: "trust" }, { price_usd: 0.002, category: "trust" },
  { price_usd: 0.003, category: "trust" }, { price_usd: 0.003, category: "trust" },
  { price_usd: 0.004, category: "trust" }, { price_usd: 0.005, category: "trust" },
];
const ctx = { entries: ENTRIES, probeDelay: 0 };
const resp402 = (atomic) => new Response("x-payment-required: " + Buffer.from(JSON.stringify({ accepts: [{ maxAmountRequired: atomic, payTo: "0xa" }] })).toString("base64"), { status: 402, headers: { "x-payment-required": Buffer.from(JSON.stringify({ accepts: [{ maxAmountRequired: atomic, payTo: "0xa" }] })).toString("base64") } });

// fair price: 0.003 vs trust median 0.003 -> 1x fair 100
let r = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: async () => resp402("3000") });
ok(r.result.verdict === "fair" && r.result.flags.length === 0, "fair verdict, got " + r.result.verdict);
ok(r.result.multiple_of_reference === 1 && r.result.reference_usd === 0.003, "median 0.003 basis category");
ok(r.result.reference_basis.includes("6 catalog entries"), "basis names category pool");

// overcharge: 0.05 vs 0.003 -> 16.7x
let r2 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: async () => resp402("50000") });
ok(r2.result.verdict === "overcharge" && r2.result.flags.includes("overcharge"), "overcharge flagged");
ok(r2.result.multiple_of_reference === 16.67, "16.67x, got " + r2.result.multiple_of_reference);
ok(/16\.67x/.test(r2.result.fixes[0]), "fix mentions multiple");

// premium risk: 0.012 -> 4x
let r3 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: async () => resp402("12000") });
ok(r3.result.verdict === "premium_risk" && r3.result.flags.includes("overcharge_risk"), "premium_risk 4x");

// underpriced: 0.0001 -> far below
let r4 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: async () => resp402("100") });
ok(r4.result.verdict === "underpriced", "underpriced flagged");

// buyer cap: fair price but above explicit cap -> over_cap + flag
let r5 = await t.run(t.validate({ url: "https://s.com/x", category: "trust", max_usd: "0.001" }).value, { ...ctx, fetch: async () => resp402("3000") });
ok(r5.result.flags.includes("buyer_cap_exceeded") && r5.result.verdict === "over_cap", "cap exceeded flagged");

// unknown category -> whole-catalog fallback basis, still works
let r6 = await t.run({ url: "https://s.com/x", category: "nope" }, { ...ctx, fetch: async () => resp402("3000") });
ok(r6.result.reference_basis.includes("whole-catalog"), "fallback basis honest");
ok(r6.result.verdict === "fair", "fair on fallback");

// no 402 -> no_quote + fix
let r7 = await t.run({ url: "https://s.com/x", category: "trust" }, { ...ctx, fetch: async () => new Response("free", { status: 200 }) });
ok(r7.result.verdict === "no_quote" && r7.result.fixes.length === 1, "no_quote honest");

ok(t.exampleQuery.category === "trust", "exampleQuery");
ok(t.outputExample.multiple_of_reference === 16.7, "outputExample shape");

console.log("ALL-13-PASS");
