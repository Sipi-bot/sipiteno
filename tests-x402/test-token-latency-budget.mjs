// Unit checks for x402-token-latency-budget (tool #253). Run: node tests-x402/test-token-latency-budget.mjs
import { tokenLatencyBudgetTool as t } from "../api/_lib/x402tools/x402-token-latency-budget.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };
const V = { responses_per_day: "5000", input_tokens: "3000", output_tokens: "800", slow_input_usd_per_mtok: "0.6", slow_output_usd_per_mtok: "2.2", fast_input_usd_per_mtok: "2.5", fast_output_usd_per_mtok: "10", slow_tokens_per_sec: "25", fast_tokens_per_sec: "150", hourly_usd: "25", days_per_month: "30" };

// validation
ok(t.validate(V).ok === true, "valid input accepted");
ok(t.validate({ ...V, hourly_usd: undefined }).error === "hourly_usd_required", "missing hourly_usd rejected");
ok(t.validate({ ...V, responses_per_day: "0" }).error === "responses_per_day_invalid", "zero volume rejected");
ok(t.validate({ ...V, output_tokens: "0" }).error === "output_tokens_invalid", "zero output tokens rejected");
ok(t.validate({ ...V, slow_tokens_per_sec: "0" }).error === "slow_tokens_per_sec_invalid", "zero slow tps rejected");
ok(t.validate({ ...V, fast_tokens_per_sec: "20000" }).error === "fast_tokens_per_sec_invalid", "fast tps over 10000 rejected");
ok(t.validate({ ...V, fast_input_usd_per_mtok: "-1" }).error === "fast_input_usd_per_mtok_invalid", "negative fast price rejected");
ok(t.validate({ ...V, days_per_month: "32" }).error === "days_per_month_invalid", "days out of range rejected");
ok(t.validate({ ...V, output_tokens: "100.5" }).error === "output_tokens_invalid", "fractional output tokens rejected");

// T1 fast pays for itself: 5000/day x30 = 150k responses; slow/call (3000*0.6+800*2.2)/1e6 = 0.00356,
// fast/call (3000*2.5+800*10)/1e6 = 0.0155; bills 534 vs 2325, premium 1791
// wait: slow 32s -> 1333.3333h, fast 5.3333s -> 222.2222h, saved 1111.1111h x $25 = 27777.7775
// totals 33867.3325 vs 7880.555, delta 25986.7775, breakeven 1791/1111.1111 = 1.6119
let r = (await t.run(t.validate(V).value)).result;
ok(r.responses_month === 150000, "150k responses per month");
ok(r.slow_seconds_per_response === 32 && r.fast_seconds_per_response === 5.3333, "32s vs 5.3333s per response");
ok(r.bill_slow_month_usd === 534 && r.bill_fast_month_usd === 2325 && r.speed_premium_month_usd === 1791, "bills 534 vs 2325, premium 1791");
ok(r.wait_hours_slow_month === 1333.3333 && r.wait_hours_fast_month === 222.2222 && r.hours_saved_month === 1111.1111, "wait 1333.3333 vs 222.2222, saved 1111.1111h");
ok(r.total_slow_month_usd === 33867.3325 && r.total_fast_month_usd === 7880.555 && r.delta_month_usd === 25986.7775, "totals 33867.3325 vs 7880.555, delta 25986.7775");
ok(r.breakeven_hourly_usd === 1.6119, "breakeven hourly 1.6119");
ok(/fast pays for itself/.test(r.headline), "25/h time value triggers fast-pays verdict");

// T2 slow wins: hourly_usd = 0 -> waiting is free, delta = 534 - 2325 = -1791
r = (await t.run(t.validate({ ...V, hourly_usd: "0" }).value)).result;
ok(r.wait_cost_slow_month_usd === 0 && r.wait_cost_fast_month_usd === 0, "zero hourly makes wait free");
ok(r.delta_month_usd === -1791 && r.total_slow_month_usd === 534, "slow total 534 beats fast by 1791");
ok(/slow wins/.test(r.headline) && /breaks even above \$1.6119/.test(r.action), "free-wait verdict picks slow at 1.6119 breakeven");

// T3 wash: 50/day, hourly 1.6 -> premium 17.91 vs saved 17.7778, delta -0.1322
r = (await t.run(t.validate({ ...V, responses_per_day: "50", hourly_usd: "1.6" }).value)).result;
ok(r.speed_premium_month_usd === 17.91 && r.wait_saved_month_usd === 17.7778, "premium 17.91 vs saved 17.7778");
ok(r.delta_month_usd === -0.1322 && /wash/.test(r.headline), "near-zero delta triggers wash verdict");

// T4 no wait to save: slow streams faster than fast model
r = (await t.run(t.validate({ ...V, slow_tokens_per_sec: "200", fast_tokens_per_sec: "100", hourly_usd: "0" }).value)).result;
ok(r.hours_saved_month === -166.6666 && /slow wins on speed too/.test(r.headline), "slow-faster-than-fast branch");

// money note carries the full arithmetic line
r = (await t.run(t.validate(V).value)).result;
ok(/150000\/mo/.test(r.money_note) && /breakeven at \$1.6119\/h/.test(r.money_note), "money_note spans responses, wait cost and breakeven");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
