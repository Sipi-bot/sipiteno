// Unit checks for x402-model-fallback-cost (tool #252). Run: node tests-x402/test-model-fallback-cost.mjs
import { modelFallbackCostTool as t } from "../api/_lib/x402tools/x402-model-fallback-cost.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };
const V = { calls_per_day: "5000", input_tokens: "3000", output_tokens: "500", primary_input_usd_per_mtok: "2.5", primary_output_usd_per_mtok: "10", fallback_input_usd_per_mtok: "6", fallback_output_usd_per_mtok: "30", spill_rate: "0.08", days_per_month: "30" };

// validation
ok(t.validate(V).ok === true, "valid input accepted");
ok(t.validate({ ...V, spill_rate: undefined }).error === "spill_rate_required", "missing spill_rate rejected");
ok(t.validate({ ...V, spill_rate: "0.95" }).error === "spill_rate_invalid", "spill_rate > 0.9 rejected");
ok(t.validate({ ...V, calls_per_day: "0" }).error === "calls_per_day_invalid", "zero volume rejected");
ok(t.validate({ ...V, input_tokens: "0" }).error === "input_tokens_invalid", "zero input tokens rejected");
ok(t.validate({ ...V, primary_output_usd_per_mtok: "0" }).error === "primary_output_usd_per_mtok_invalid", "zero primary output price rejected");
ok(t.validate({ ...V, fallback_input_usd_per_mtok: "-1" }).error === "fallback_input_usd_per_mtok_invalid", "negative fallback price rejected");
ok(t.validate({ ...V, days_per_month: "32" }).error === "days_per_month_invalid", "days out of range rejected");
ok(t.validate({ ...V, input_tokens: "100.5" }).error === "input_tokens_invalid", "fractional input tokens rejected");

// T1 cheap insurance: 5000/day x30 = 150k calls; primary/call (3000*2.5+500*10)/1e6 = 0.0125;
// fallback/call (3000*6+500*30)/1e6 = 0.033 (164% premium); spill 8% = 12000 calls, keep 138000
// primary bill 1725 + fallback bill 396 = 2121; all-primary 1875; premium 246 = 11.5983% of bill
let r = (await t.run(t.validate(V).value)).result;
ok(r.calls_month === 150000 && r.spill_calls === 12000 && r.keep_calls === 138000, "150k calls, 12k spill, 138k kept");
ok(r.primary_per_call_usd === 0.0125 && r.fallback_per_call_usd === 0.033 && r.premium_per_call_usd === 0.0205, "per-call 0.0125 vs 0.033, premium 0.0205");
ok(r.premium_pct === 164, "fallback premium 164% per call");
ok(r.primary_bill_usd === 1725 && r.fallback_bill_usd === 396 && r.total_month_usd === 2121, "bills 1725 + 396 = 2121");
ok(r.all_primary_month_usd === 1875 && r.premium_month_usd === 246 && r.premium_share_pct === 11.5983, "premium 246 = 11.5983% of bill");
ok(/cheap insurance/.test(r.headline) && !/cap the spill/.test(r.headline), "8% spill below cap line triggers cheap-insurance verdict");

// T2 cap the spill: spill 40% -> spill 60000, keep 90000; primary 1125 + fallback 1980 = 3105; premium 1230
r = (await t.run(t.validate({ ...V, spill_rate: "0.4" }).value)).result;
ok(r.spill_calls === 60000 && r.primary_bill_usd === 1125 && r.fallback_bill_usd === 1980, "40% spill bills 1125 + 1980");
ok(r.total_month_usd === 3105 && r.premium_month_usd === 1230, "total 3105, premium 1230");
ok(/cap the spill/.test(r.headline) && /164% more per call/.test(r.headline), "high spill + 2x premium triggers cap verdict");
ok(/cannot pass \$187\.5\/mo/.test(r.action), "cap action sets alert line at 10% of all-primary bill");

// T3 noise: 5/day x30 = 150 calls; tiny per-call prices; premium 0.0012 < 10
r = (await t.run(t.validate({ calls_per_day: "5", input_tokens: "100", output_tokens: "100", primary_input_usd_per_mtok: "1", primary_output_usd_per_mtok: "2", fallback_input_usd_per_mtok: "1.5", fallback_output_usd_per_mtok: "3", spill_rate: "0.05", days_per_month: "30" }).value)).result;
ok(r.total_month_usd === 0.0462 && r.premium_month_usd === 0.0012 && /noise/.test(r.headline), "tiny volume noise branch");

// T4 fallback is the deal: fallback 2/8 -> per-call 0.01 < 0.0125; total 1845 < all-primary 1875
r = (await t.run(t.validate({ ...V, fallback_input_usd_per_mtok: "2", fallback_output_usd_per_mtok: "8" }).value)).result;
ok(r.fallback_per_call_usd === 0.01 && r.premium_per_call_usd === -0.0025, "cheaper fallback per-call 0.01, premium -0.0025");
ok(r.total_month_usd === 1845 && r.premium_month_usd === -30 && /fallback is the deal/.test(r.headline), "mix bill 1845 beats all-primary 1875 by 30");
ok(/shifting just 10% more calls saves \$37\.5\/mo/.test(r.action), "deal action prices a 10% shift at 37.5/mo");

// money note carries the full arithmetic line
r = (await t.run(t.validate(V).value)).result;
ok(/150000 calls\/mo/.test(r.money_note) && /premium over all-primary \$1875\/mo/.test(r.money_note), "money_note spans calls, spill and premium");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
