import assert from "node:assert/strict";
import { retentionBarCheckTool as t } from "../api/_lib/x402tools/x402-retention-bar-check.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-retention-bar-check", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-retention-bar-check"), "desc opens with slug");

ok(!t.validate({ funded_wallets: "40" }).ok, "missing fields rejected");
ok(!t.validate({ funded_wallets: "0", topped_up_within_30d: "0", minutes_to_first_payment: "10" }).ok, "zero funded rejected");
ok(!t.validate({ funded_wallets: "40", topped_up_within_30d: "50", minutes_to_first_payment: "10" }).ok, "topped > funded rejected");
ok(!t.validate({ funded_wallets: "40.5", topped_up_within_30d: "10", minutes_to_first_payment: "10" }).ok, "fractional funded rejected");
ok(!t.validate({ funded_wallets: "40", topped_up_within_30d: "10", minutes_to_first_payment: "-1" }).ok, "negative minutes rejected");

// example: 29/40 = 73% fail topup, 35 min fail latency -> below_bar
let r = await t.run(t.validate({ funded_wallets: "40", topped_up_within_30d: "29", minutes_to_first_payment: "35" }).value);
ok(r.result.verdict === "below_bar", "below_bar verdict");
ok(r.result.topup_rate_pct === 73 && r.result.topup_pass === false, "topup 73% fail");
ok(r.result.latency_pass === false, "latency fail");
ok(r.result.fixes.length === 2 && /11 wallets did not return/.test(r.result.fixes[0]), "lost wallets counted");
ok(/shorten your onboarding/.test(r.result.fixes[1]), "latency fix");
ok(r.result.industry_bar.topup_rate_pct === 89, "industry bar present");

// above bar: 90% topup, 10 min latency
let r2 = await t.run(t.validate({ funded_wallets: "100", topped_up_within_30d: "90", minutes_to_first_payment: "10" }).value);
ok(r2.result.verdict === "above_bar" && /renews like/.test(r2.result.fixes[0]), "above_bar");

// pass topup, fail latency only -> focused fix
let r3 = await t.run(t.validate({ funded_wallets: "100", topped_up_within_30d: "90", minutes_to_first_payment: "55" }).value);
ok(r3.result.fixes.some(f => /onboarding speed only/.test(f)), "latency-only hint");

// boundary: exactly 89% and 18 min -> pass both
let r4 = await t.run(t.validate({ funded_wallets: "100", topped_up_within_30d: "89", minutes_to_first_payment: "18" }).value);
ok(r4.result.verdict === "above_bar", "boundary pass");

// zero topups, huge latency
let r5 = await t.run(t.validate({ funded_wallets: "10", topped_up_within_30d: "0", minutes_to_first_payment: "500" }).value);
ok(r5.result.topup_rate_pct === 0 && r5.result.verdict === "below_bar", "zero retention honest");

ok(t.exampleQuery.funded_wallets === "40", "exampleQuery");
ok(t.outputExample.fixes.length === 2, "outputExample shape");

console.log("ALL-14-PASS");
