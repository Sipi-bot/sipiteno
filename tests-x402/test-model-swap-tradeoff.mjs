// Unit checks for x402-model-swap-tradeoff (tool #254). Run: node tests-x402/test-model-swap-tradeoff.mjs
import { modelSwapTradeoffTool as t } from "../api/_lib/x402tools/x402-model-swap-tradeoff.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };
const V = { requests_per_day: "10000", input_tokens: "2000", output_tokens: "600", current_input_usd_per_mtok: "1.2", current_output_usd_per_mtok: "6", new_input_usd_per_mtok: "0.5", new_output_usd_per_mtok: "2.5", quality_delta_pct: "-3", quality_usd_per_pct_month: "200", migration_hours: "40", hourly_usd: "80", days_per_month: "30" };

// validation
ok(t.validate(V).ok === true, "valid input accepted");
ok(t.validate({ ...V, quality_usd_per_pct_month: undefined }).error === "quality_usd_per_pct_month_required", "missing quality_usd_per_pct_month rejected");
ok(t.validate({ ...V, requests_per_day: "0" }).error === "requests_per_day_invalid", "zero volume rejected");
ok(t.validate({ ...V, new_input_usd_per_mtok: "0" }).error === "new_input_usd_per_mtok_invalid", "zero new price rejected");
ok(t.validate({ ...V, quality_delta_pct: "-120" }).error === "quality_delta_pct_invalid", "quality delta out of range rejected");
ok(t.validate({ ...V, migration_hours: "2001" }).error === "migration_hours_invalid", "migration hours over 2000 rejected");
ok(t.validate({ ...V, hourly_usd: "-1" }).error === "hourly_usd_invalid", "negative hourly rejected");
ok(t.validate({ ...V, days_per_month: "0" }).error === "days_per_month_invalid", "zero days rejected");
ok(t.validate({ ...V, output_tokens: "600.5" }).error === "output_tokens_invalid", "fractional output tokens rejected");

// T1 migrate: 10000/day x30 = 300k calls; current/call (2000*1.2+600*6)/1e6 = 0.006 -> $1800/mo,
// new/call (2000*0.5+600*2.5)/1e6 = 0.0025 -> $750/mo; token saving 1050;
// 3pp drop costs 600 -> net 450; migration 40h x $80 = 3200; payback 3200/450 = 7.1111
let r = (await t.run(t.validate(V).value)).result;
ok(r.requests_month === 300000, "300k calls per month");
ok(r.bill_current_month_usd === 1800 && r.bill_new_month_usd === 750 && r.bill_delta_month_usd === 1050, "bills 1800 vs 750, token saving 1050");
ok(r.quality_impact_month_usd === 600 && r.net_monthly_usd === 450, "quality drop costs 600, net 450/mo");
ok(r.one_time_migration_usd === 3200 && r.breakeven_months === 7.1111, "migration 3200, payback 7.1111 months");
ok(/^migrate:/.test(r.headline) && /7.1111 months/.test(r.headline), "migrate verdict with payback window");

// T2 stay: quality drop 8pp costs 1600, net 1050-1600 = -550, but token saving positive -> stay branch
r = (await t.run(t.validate({ ...V, quality_delta_pct: "-8" }).value)).result;
ok(r.quality_impact_month_usd === 1600 && r.net_monthly_usd === -550, "8pp drop costs 1600, net -550");
ok(/^stay:/.test(r.headline) && /quality drop costs \$1600/.test(r.headline), "stay verdict prices the quality gap");

// T3 wash: 5pp drop x $210 = 1050 exactly offsets the 1050 token saving
r = (await t.run(t.validate({ ...V, quality_delta_pct: "-5", quality_usd_per_pct_month: "210" }).value)).result;
ok(r.net_monthly_usd === 0 && r.breakeven_months === null, "exact offset nets 0, breakeven null");
ok(/wash/.test(r.headline), "wash verdict at zero net");

// T4 migrate now: swap to a cheaper AND better model: 2pp gain = -400 impact, net 1450, payback 3200/1450 = 2.2069
r = (await t.run(t.validate({ ...V, quality_delta_pct: "2" }).value)).result;
ok(r.quality_impact_month_usd === -400 && r.net_monthly_usd === 1450, "2pp gain earns 400, net 1450");
ok(r.breakeven_months === 2.2069 && /^migrate now:/.test(r.headline), "migrate-now verdict at 2.2069 payback");

// money note carries the full arithmetic line
r = (await t.run(t.validate(V).value)).result;
ok(/300000\/mo calls/.test(r.money_note) && /pays back in 7.1111 months/.test(r.money_note), "money_note spans bills, quality, migration, payback");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
