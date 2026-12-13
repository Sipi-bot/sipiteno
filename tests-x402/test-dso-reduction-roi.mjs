// tests-x402/test-dso-reduction-roi.mjs — offline checks for x402-dso-reduction-roi
import { dsoReductionRoi, dsoVerdict, dsoReductionRoiTool } from "../api/_lib/x402tools/x402-dso-reduction-roi.mjs";

const base = {
  monthly_invoiced_revenue_usd: 120000,
  current_dso_days: 45,
  target_dso_days: 30,
  factoring_fee_pct: 1.5,
  dunning_labor_hours: 4,
  ops_hourly_usd: 35,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", dsoReductionRoiTool.slug === "x402-dso-reduction-roi");
ok("path", dsoReductionRoiTool.path === "/api/x402/x402-dso-reduction-roi");
ok("priceAtomic", dsoReductionRoiTool.priceAtomic === 2000);
ok("priceLabel", dsoReductionRoiTool.priceLabel === "0.002");
ok("description length <= 500", dsoReductionRoiTool.description.length <= 500);
ok("description has slug", dsoReductionRoiTool.description.includes("x402-dso-reduction-roi"));
ok("required trio", dsoReductionRoiTool.required.length === 3 && dsoReductionRoiTool.required.includes("monthly_invoiced_revenue_usd") && dsoReductionRoiTool.required.includes("current_dso_days") && dsoReductionRoiTool.required.includes("target_dso_days"));
ok("exampleQuery all strings", Object.values(dsoReductionRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing revenue", dsoReductionRoiTool.validate({}).error === "MONTHLY_INVOICED_REVENUE_USD_REQUIRED");
ok("blank revenue", dsoReductionRoiTool.validate({ monthly_invoiced_revenue_usd: " " }).error === "MONTHLY_INVOICED_REVENUE_USD_REQUIRED");
ok("revenue zero", dsoReductionRoiTool.validate({ ...base, monthly_invoiced_revenue_usd: 0 }).error === "MONTHLY_INVOICED_REVENUE_USD_INVALID (POSITIVE NUMBER)");
ok("revenue negative", dsoReductionRoiTool.validate({ ...base, monthly_invoiced_revenue_usd: -5 }).error === "MONTHLY_INVOICED_REVENUE_USD_INVALID (POSITIVE NUMBER)");
ok("missing current dso", dsoReductionRoiTool.validate({ monthly_invoiced_revenue_usd: 120000 }).error === "CURRENT_DSO_DAYS_REQUIRED");
ok("current dso zero", dsoReductionRoiTool.validate({ ...base, current_dso_days: 0 }).error === "CURRENT_DSO_DAYS_INVALID (POSITIVE NUMBER)");
ok("missing target dso", dsoReductionRoiTool.validate({ monthly_invoiced_revenue_usd: 120000, current_dso_days: 45 }).error === "TARGET_DSO_DAYS_REQUIRED");
ok("target dso zero", dsoReductionRoiTool.validate({ ...base, target_dso_days: 0 }).error === "TARGET_DSO_DAYS_INVALID (POSITIVE NUMBER)");
ok("target equals current guard", dsoReductionRoiTool.validate({ ...base, target_dso_days: 45 }).error === "TARGET_DSO_DAYS_INVALID (MUST BE BELOW CURRENT_DSO_DAYS)");
ok("target above current guard", dsoReductionRoiTool.validate({ ...base, target_dso_days: 46 }).error === "TARGET_DSO_DAYS_INVALID (MUST BE BELOW CURRENT_DSO_DAYS)");
ok("fee negative", dsoReductionRoiTool.validate({ ...base, factoring_fee_pct: -1 }).error === "FACTORING_FEE_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("hours negative", dsoReductionRoiTool.validate({ ...base, dunning_labor_hours: -2 }).error === "DUNNING_LABOR_HOURS_INVALID (NON-NEGATIVE NUMBER)");
ok("hourly zero", dsoReductionRoiTool.validate({ ...base, ops_hourly_usd: 0 }).error === "OPS_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", dsoReductionRoiTool.validate(base).ok === true);
ok("strings coerced", dsoReductionRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_invoiced_revenue_usd === 120000);

// defaults
const defaults = dsoReductionRoiTool.validate({ monthly_invoiced_revenue_usd: "50000", current_dso_days: "40", target_dso_days: "35" }).value;
ok("default fee 1.5", defaults.factoring_fee_pct === 1.5);
ok("default hours 4", defaults.dunning_labor_hours === 4);
ok("default hourly 35", defaults.ops_hourly_usd === 35);

// hand fixture: 120k/mo, dso 45->30 -> delta 15; cash 120000*15/30 = 60000;
// late fee 120000*0.005 = 600; annualized 60000*12*0.08 + 600 = 58200;
// gross 4850; dunning 140; factoring 1800; delta 15 -> tune_dunning; net 4710
const r = dsoReductionRoi(base);
ok("cash_released 60000", r.cash_released_usd === 60000);
ok("late_fee_recovery 600", r.late_fee_recovery_usd === 600);
ok("annualized 58200", r.annualized_benefit_usd === 58200);
ok("gross monthly 4850", r.gross_monthly_benefit_usd === 4850);
ok("dunning_cost 140", r.dunning_cost_usd === 140);
ok("factoring_cost 1800", r.factoring_cost_if_used_usd === 1800);
ok("delta 15", r.dso_delta_days === 15);
ok("fixture verdict tune_dunning", r.verdict === "tune_dunning");
ok("net_monthly 4710", r.net_monthly_usd === 4710);
ok("headline mentions 60000", r.headline.includes("60000.00"));
ok("money_note dunning problem", r.money_note.includes("dunning problem"));
ok("action mentions re-run", r.action.includes("re-run"));

// use_factoring branch: dso 45->25 -> delta 20; cash 80000;
// annualized 76800+600 = 77400; gross 6450; factoring 1800 < 6450 -> justified; net 4510
const factored = dsoReductionRoi({ ...base, target_dso_days: 25 });
ok("factored cash 80000", factored.cash_released_usd === 80000);
ok("factored annualized 77400", factored.annualized_benefit_usd === 77400);
ok("factored verdict use_factoring", factored.verdict === "use_factoring");
ok("factored net 4510", factored.net_monthly_usd === 4510);
ok("factored money_note fraction", factored.money_note.includes("fraction of the monthly benefit"));

// fee not justified: 60% fee -> factoring 72000 > gross 6450 -> falls back to tune_dunning
const unjust = dsoReductionRoi({ ...base, target_dso_days: 25, factoring_fee_pct: 60 });
ok("unjust factoring cost 72000", unjust.factoring_cost_if_used_usd === 72000);
ok("unjust verdict tune_dunning", unjust.verdict === "tune_dunning");
ok("unjust net excludes factoring", unjust.net_monthly_usd === 6310);

// cashflow_healthy branch: dso 45->41 -> delta 4; cash 16000;
// annualized 15360+600 = 15960; gross 1330; net 1190
const healthy = dsoReductionRoi({ ...base, target_dso_days: 41 });
ok("healthy cash 16000", healthy.cash_released_usd === 16000);
ok("healthy verdict cashflow_healthy", healthy.verdict === "cashflow_healthy");
ok("healthy net 1190", healthy.net_monthly_usd === 1190);
ok("healthy money_note hold process", healthy.money_note.includes("hold the current process"));

// verdict boundaries at 5 and 15
ok("delta 5 -> tune_dunning", dsoReductionRoi({ ...base, target_dso_days: 40 }).verdict === "tune_dunning");
ok("delta 16 -> use_factoring", dsoReductionRoi({ ...base, target_dso_days: 29 }).verdict === "use_factoring");
ok("delta 15 helper tune", dsoVerdict(15, 100, 200) === "tune_dunning");
ok("delta 4.9 helper healthy", dsoVerdict(4.9, 100, 200) === "cashflow_healthy");
ok("delta 5 helper tune", dsoVerdict(5, 100, 200) === "tune_dunning");
ok("delta 15.5 fee justified helper use_factoring", dsoVerdict(15.5, 100, 200) === "use_factoring");
ok("delta 15.5 fee unjust helper tune", dsoVerdict(15.5, 300, 200) === "tune_dunning");
ok("fee equal benefit helper tune", dsoVerdict(20, 200, 200) === "tune_dunning");

// rounding: 33333.33/mo, dso 47->31 -> delta 16; cash r2(17777.776)=17777.78;
// late fee r2(166.6665)=166.67; annualized r2(17777.78*0.96)+166.67 = 17066.67+166.67 = 17233.34;
// gross 1436.11; factoring r2(499.99995)=500; net 1436.11-140-500 = 796.11
const rounding = dsoReductionRoi({ monthly_invoiced_revenue_usd: 33333.33, current_dso_days: 47, target_dso_days: 31 });
ok("rounding cash r2", rounding.cash_released_usd === 17777.78);
ok("rounding late fee r2", rounding.late_fee_recovery_usd === 166.67);
ok("rounding annualized r2", rounding.annualized_benefit_usd === 17233.34);
ok("rounding gross r2", rounding.gross_monthly_benefit_usd === 1436.11);
ok("rounding factoring r2", rounding.factoring_cost_if_used_usd === 500);
ok("rounding verdict use_factoring", rounding.verdict === "use_factoring");
ok("rounding net r2", rounding.net_monthly_usd === 796.11);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(dsoReductionRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in dsoReductionRoiTool.outputExample));
ok("outputExample numbers are numbers", ["cash_released_usd", "late_fee_recovery_usd", "annualized_benefit_usd", "gross_monthly_benefit_usd", "dunning_cost_usd", "factoring_cost_if_used_usd", "net_monthly_usd", "dso_delta_days"].every((k) => typeof dsoReductionRoiTool.outputExample[k] === "number"));
const exampleRun = await dsoReductionRoiTool.run(dsoReductionRoiTool.validate(dsoReductionRoiTool.exampleQuery).value);
ok("example run matches outputExample", ["cash_released_usd", "late_fee_recovery_usd", "annualized_benefit_usd", "gross_monthly_benefit_usd", "dunning_cost_usd", "factoring_cost_if_used_usd", "net_monthly_usd", "dso_delta_days", "verdict"].every((k) => exampleRun[k] === dsoReductionRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
