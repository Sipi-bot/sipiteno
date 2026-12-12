// Unit checks for x402-structured-output-tax (tool #251). Run: node tests-x402/test-structured-output-tax.mjs
import { structuredOutputTaxTool as t } from "../api/_lib/x402tools/x402-structured-output-tax.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };
const V = { calls_per_day: "2000", schema_tokens: "1200", output_tokens: "400", input_usd_per_mtok: "2.5", output_usd_per_mtok: "10", freeform_fail_rate: "0.05", days_per_month: "30" };

// validation
ok(t.validate(V).ok === true, "valid input accepted");
ok(t.validate({ ...V, days_per_month: undefined }).error === "days_per_month_required", "missing days_per_month rejected");
ok(t.validate({ ...V, freeform_fail_rate: "1" }).error === "freeform_fail_rate_invalid", "fail rate >= 0.9 rejected");
ok(t.validate({ ...V, calls_per_day: "0" }).error === "calls_per_day_invalid", "zero volume rejected");
ok(t.validate({ ...V, output_usd_per_mtok: "0" }).error === "output_usd_per_mtok_invalid", "zero output price rejected");
ok(t.validate({ ...V, schema_tokens: "120.5" }).error === "schema_tokens_invalid", "fractional schema tokens rejected");

// math T1: 2000/day x30 = 60k calls; schema 1200 tok -> 72M tok x $2.5 = $180 tax; base 24M x $10 = $240; structured $420
// free-form: 60000/0.95 = 63157.89 calls -> 252.6316; savings 167.3684; schema 1200 > 800 -> trim branch
let r = (await t.run(t.validate(V).value)).result;
ok(r.calls_month === 60000 && r.schema_tax_usd === 180 && r.structured_month_usd === 420, "structured bill 180 tax + 240 base = 420");
ok(r.freeform_month_usd === 252.6316 && r.freeform_expected_calls === 63158, "free-form retry-loop bill 252.6316 over 63158 calls");
ok(r.freeform_savings_usd === 167.3684 && r.breakeven_fail_rate === 0.4286, "savings 167.3684, breakeven 42.86%");
ok(/trim the schema/.test(r.headline), "big-schema branch triggers trim verdict");
ok(/every 100 tokens trimmed saves \$15\/mo/.test(r.action), "trim action prices 100-token cut at $15/mo");

// T2 schema worth it: p=0.5 -> free-form 120k calls -> $480 > $420
r = (await t.run(t.validate({ ...V, freeform_fail_rate: "0.5" }).value)).result;
ok(r.freeform_month_usd === 480 && r.retries_saved_usd === 60 && /schema worth it/.test(r.headline), "high fail rate: schema worth it, saves 60");

// T3 noise: 5/day x30 = 150 calls; schema 100 tok in $1 = 0.015; base 150x100x2/1e6 = 0.03; structured 0.045; free-form 166.67 calls = 0.0333; savings 0.0117 < 10
r = (await t.run(t.validate({ calls_per_day: "5", schema_tokens: "100", output_tokens: "100", input_usd_per_mtok: "1", output_usd_per_mtok: "2", freeform_fail_rate: "0.1", days_per_month: "30" }).value)).result;
ok(r.structured_month_usd === 0.045 && r.freeform_month_usd === 0.0333 && /noise/.test(r.headline), "tiny volume noise branch");

// T4 drop the schema: 1000/day x30 = 30k; schema 200 tok x $2 = $12; base 9M x $8 = $72; structured 84; free-form /0.98 = 30612 calls = 73.4694; savings 10.5306; schema <= 800, p < 0.25
r = (await t.run(t.validate({ calls_per_day: "1000", schema_tokens: "200", output_tokens: "300", input_usd_per_mtok: "2", output_usd_per_mtok: "8", freeform_fail_rate: "0.02", days_per_month: "30" }).value)).result;
ok(r.schema_tax_usd === 12 && r.structured_month_usd === 84 && r.freeform_month_usd === 73.4694, "drop-case math 84 vs 73.4694");
ok(r.freeform_savings_usd === 10.5306 && /drop the schema/.test(r.headline), "small-schema branch triggers drop verdict at 10.5306");

// T5 fragile win: schema 800 tok x $5/M input = $120 tax, structured $192, base $72;
// free-form /0.7 = 42857 calls = 102.8571 -> savings 89.1429 >= 10 but p >= 0.25; breakeven 1-72/192 = 0.625
r = (await t.run(t.validate({ calls_per_day: "1000", schema_tokens: "800", output_tokens: "300", input_usd_per_mtok: "5", output_usd_per_mtok: "8", freeform_fail_rate: "0.3", days_per_month: "30" }).value)).result;
ok(r.schema_tax_usd === 120 && r.structured_month_usd === 192 && r.freeform_month_usd === 102.8571, "fragile-case math 192 vs 102.8571");
ok(r.freeform_savings_usd === 89.1429, "fragile-case savings 89.1429");
ok(/fragile win/.test(r.headline) && r.breakeven_fail_rate === 0.625 && /48% of the 62\.5%/.test(r.headline), "fragile-win branch with 62.5% breakeven, 48% headroom eaten");

// per-call price: T1 structured 420 / 60000 calls = 0.007
r = (await t.run(t.validate(V).value)).result;
ok(r.per_call_usd_structured === 0.007, "per-call structured price 0.007");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
