import assert from "node:assert/strict";
import { agentCredentialExposureTool as t } from "../api/_lib/x402tools/x402-agent-credential-exposure.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-agent-credential-exposure", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-agent-credential-exposure"), "desc opens with slug");

ok(!t.validate({ store_credentials: "maybe" }).ok, "invalid answer rejected");
ok(!t.validate({}).ok, "missing fields rejected");
ok(t.validate({ store_credentials: "yes", accept_single_use_tokens: "false", log_payment_fields: "1", email_payment_data: "n", third_party_shared: "no" }).value.store_credentials === true, "answer aliases parsed");

// example: stores + logs + no tokens = 40+20+10 = 70 medium
let r = await t.run(t.validate({ store_credentials: "y", accept_single_use_tokens: "n", log_payment_fields: "y", email_payment_data: "n", third_party_shared: "n" }).value);
ok(r.result.exposure_score === 70 && r.result.verdict === "high_exposure", "70 -> high_exposure, got " + r.result.verdict);
ok(r.result.red_flags.length === 3 && r.result.green_flags.length === 2, "flags 3/2");
ok(r.result.migration_steps.length === 3, "3 migration steps");

// everything wrong = 100 high
let r2 = await t.run(t.validate({ store_credentials: "y", accept_single_use_tokens: "n", log_payment_fields: "y", email_payment_data: "y", third_party_shared: "y" }).value);
ok(r2.result.exposure_score === 100 && r2.result.verdict === "high_exposure", "high 100");
ok(r2.result.migration_steps.length === 5, "5 steps");

// fully tokenized = 0 tokenized_ready
let r3 = await t.run(t.validate({ store_credentials: "n", accept_single_use_tokens: "y", log_payment_fields: "n", email_payment_data: "n", third_party_shared: "n" }).value);
ok(r3.result.exposure_score === 0 && r3.result.verdict === "tokenized_ready", "tokenized_ready 0");
ok(/say so in your listing/.test(r3.result.migration_steps[0]), "marketing nudge for clean sellers");

// low: only missing token acceptance = 10
let r4 = await t.run(t.validate({ store_credentials: "n", accept_single_use_tokens: "n", log_payment_fields: "n", email_payment_data: "n", third_party_shared: "n" }).value);
ok(r4.result.exposure_score === 10 && r4.result.verdict === "low_exposure", "low 10");

ok(t.exampleQuery.store_credentials === "y", "exampleQuery");
ok(t.outputExample.exposure_score === 80, "outputExample score");
ok(Array.isArray(t.outputExample.industry_shift.evidence) && t.outputExample.industry_shift.evidence.length === 2, "industry evidence");

console.log("ALL-11-PASS");
