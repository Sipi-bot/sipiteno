// tests-x402/test-csat-roi-fit.mjs — offline checks for x402-csat-roi-fit
import { csatRoiFit, csatRoiVerdict, csatRoiFitTool } from "../api/_lib/x402tools/x402-csat-roi-fit.mjs";

const base = {
  customers: 500,
  arpu_usd: 49,
  csat_now_pct: 68,
  csat_target_pct: 82,
  survey_program_cost_usd: 150,
  fix_budget_usd_monthly: 400,
  churn_sensitivity_pct: 2,
  churn_now_pct: 5,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", csatRoiFitTool.slug === "x402-csat-roi-fit");
ok("path", csatRoiFitTool.path === "/api/x402/x402-csat-roi-fit");
ok("priceAtomic", csatRoiFitTool.priceAtomic === 2000);
ok("priceLabel", csatRoiFitTool.priceLabel === "0.002");
ok("description length <= 500", csatRoiFitTool.description.length <= 500);
ok("description has slug", csatRoiFitTool.description.includes("x402-csat-roi-fit"));
ok("required quad", csatRoiFitTool.required.length === 4 && ["customers", "arpu_usd", "csat_now_pct", "csat_target_pct"].every((k) => csatRoiFitTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(csatRoiFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing customers", csatRoiFitTool.validate({}).error === "CUSTOMERS_REQUIRED");
ok("blank customers", csatRoiFitTool.validate({ customers: " " }).error === "CUSTOMERS_REQUIRED");
ok("customers zero", csatRoiFitTool.validate({ ...base, customers: 0 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers negative", csatRoiFitTool.validate({ ...base, customers: -3 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers non-integer", csatRoiFitTool.validate({ ...base, customers: 2.5 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("missing arpu", csatRoiFitTool.validate({ customers: 500 }).error === "ARPU_USD_REQUIRED");
ok("arpu zero", csatRoiFitTool.validate({ ...base, arpu_usd: 0 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("arpu negative", csatRoiFitTool.validate({ ...base, arpu_usd: -1 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("missing csat_now", csatRoiFitTool.validate({ customers: 500, arpu_usd: 49 }).error === "CSAT_NOW_PCT_REQUIRED");
ok("csat_now over 100", csatRoiFitTool.validate({ ...base, csat_now_pct: 101 }).error === "CSAT_NOW_PCT_INVALID (NUMBER 0..100)");
ok("csat_now negative", csatRoiFitTool.validate({ ...base, csat_now_pct: -1 }).error === "CSAT_NOW_PCT_INVALID (NUMBER 0..100)");
ok("missing csat_target", csatRoiFitTool.validate({ customers: 500, arpu_usd: 49, csat_now_pct: 68 }).error === "CSAT_TARGET_PCT_REQUIRED");
ok("csat_target over 100", csatRoiFitTool.validate({ ...base, csat_target_pct: 120 }).error === "CSAT_TARGET_PCT_INVALID (NUMBER 0..100)");
ok("survey negative", csatRoiFitTool.validate({ ...base, survey_program_cost_usd: -10 }).error === "SURVEY_PROGRAM_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("fix budget negative", csatRoiFitTool.validate({ ...base, fix_budget_usd_monthly: -1 }).error === "FIX_BUDGET_USD_MONTHLY_INVALID (NON-NEGATIVE NUMBER)");
ok("sensitivity negative", csatRoiFitTool.validate({ ...base, churn_sensitivity_pct: -2 }).error === "CHURN_SENSITIVITY_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("churn_now negative", csatRoiFitTool.validate({ ...base, churn_now_pct: -5 }).error === "CHURN_NOW_PCT_INVALID (NUMBER 0..100)");
ok("churn_now over 100", csatRoiFitTool.validate({ ...base, churn_now_pct: 150 }).error === "CHURN_NOW_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", csatRoiFitTool.validate(base).ok === true);
ok("strings coerced", csatRoiFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers === 500);

// defaults
const defaults = csatRoiFitTool.validate({ customers: "500", arpu_usd: "49", csat_now_pct: "68", csat_target_pct: "82" }).value;
ok("default survey 0", defaults.survey_program_cost_usd === 0);
ok("default fix 0", defaults.fix_budget_usd_monthly === 0);
ok("default sensitivity 2", defaults.churn_sensitivity_pct === 2);
ok("default churn_now 5", defaults.churn_now_pct === 5);

// hand fixture: MRR 500*49 = 24500; gain 14 -> drop 2.8pp; churn 5% -> 2.2%;
// churn revenue 1225 -> 539; saved 686/mo (8232/yr); cost 550; net 136;
// roi 686/550 = 1.25 < 2x hurdle -> fix_top_tickets
const r = csatRoiFit(base);
ok("csat_gain_pts 14", r.csat_gain_pts === 14);
ok("churn_rate_drop_pct 2.8", r.churn_rate_drop_pct === 2.8);
ok("churn_rate_at_target 2.2", r.churn_rate_at_target_pct === 2.2);
ok("churn_revenue_at_current 1225", r.churn_revenue_at_current === 1225);
ok("churn_revenue_at_target 539", r.churn_revenue_at_target === 539);
ok("revenue_saved_monthly 686", r.revenue_saved_monthly === 686);
ok("revenue_saved_annual 8232", r.revenue_saved_annual === 8232);
ok("total_cost_monthly 550", r.total_cost_monthly === 550);
ok("net_benefit_monthly 136", r.net_benefit_monthly === 136);
ok("roi_multiple 1.25", r.roi_multiple === 1.25);
ok("fixture verdict fix_top_tickets", r.verdict === "fix_top_tickets");
ok("fixture headline mentions 686.00", r.headline.includes("686.00"));
ok("fixture money_note 2x hurdle", r.money_note.includes("2x hurdle"));

// invest_csat branch: exampleQuery math: MRR 800*59 = 47200; gain 18 ->
// drop 4.5pp; churn 6% -> 1.5%; churn revenue 2832 -> 708; saved 2124;
// cost 470; net 1654; roi 4.52; 2124 >= 940 -> invest_csat
const invest = csatRoiFit(csatRoiFitTool.validate(csatRoiFitTool.exampleQuery).value);
ok("invest gain 18", invest.csat_gain_pts === 18);
ok("invest churn drop 4.5", invest.churn_rate_drop_pct === 4.5);
ok("invest churn at target 1.5", invest.churn_rate_at_target_pct === 1.5);
ok("invest churn revenue current 2832", invest.churn_revenue_at_current === 2832);
ok("invest revenue saved 2124", invest.revenue_saved_monthly === 2124);
ok("invest annual 25488", invest.revenue_saved_annual === 25488);
ok("invest cost 470", invest.total_cost_monthly === 470);
ok("invest net 1654", invest.net_benefit_monthly === 1654);
ok("invest roi 4.52", invest.roi_multiple === 4.52);
ok("invest verdict", invest.verdict === "invest_csat");
ok("invest money_note fund it", invest.money_note.includes("fund it"));

// boundary verdicts via helper
ok("boundary saved == 2*cost -> invest", csatRoiVerdict(10, 200, 100) === "invest_csat");
ok("boundary saved just under 2*cost -> fix", csatRoiVerdict(10, 199.99, 100) === "fix_top_tickets");
ok("boundary gain 0 -> healthy", csatRoiVerdict(0, 500, 0) === "csat_healthy");
ok("boundary negative gain -> healthy", csatRoiVerdict(-3, 500, 0) === "csat_healthy");
ok("boundary saved 0 -> healthy", csatRoiVerdict(10, 0, 0) === "csat_healthy");
ok("boundary zero cost invest", csatRoiVerdict(10, 1, 0) === "invest_csat");

// csat_healthy branch: target <= now -> no lift, saved 0
const healthy = csatRoiFit({ ...base, csat_target_pct: 68 });
ok("healthy gain 0", healthy.csat_gain_pts === 0);
ok("healthy churn drop 0", healthy.churn_rate_drop_pct === 0);
ok("healthy churn at target unchanged", healthy.churn_rate_at_target_pct === 5);
ok("healthy saved 0", healthy.revenue_saved_monthly === 0);
ok("healthy verdict", healthy.verdict === "csat_healthy");
ok("healthy money_note no lift", healthy.money_note.includes("no lift to buy"));
const aboveTarget = csatRoiFit({ ...base, csat_target_pct: 50 });
ok("target below now -> gain 0", aboveTarget.csat_gain_pts === 0);
ok("target below now -> healthy", aboveTarget.verdict === "csat_healthy");

// zero sensitivity: lift moves no churn -> csat_healthy even with gain
const zeroSens = csatRoiFit({ ...base, churn_sensitivity_pct: 0 });
ok("zero sens gain 14", zeroSens.csat_gain_pts === 14);
ok("zero sens churn drop 0", zeroSens.churn_rate_drop_pct === 0);
ok("zero sens saved 0", zeroSens.revenue_saved_monthly === 0);
ok("zero sens verdict healthy", zeroSens.verdict === "csat_healthy");

// clamp: churn_now 1 with drop 2pp -> target rate floors at 0
const clamped = csatRoiFit({ customers: 100, arpu_usd: 10, csat_now_pct: 60, csat_target_pct: 70, survey_program_cost_usd: 0, fix_budget_usd_monthly: 0, churn_sensitivity_pct: 2, churn_now_pct: 1 });
ok("clamp target rate 0", clamped.churn_rate_at_target_pct === 0);
ok("clamp churn revenue current 10", clamped.churn_revenue_at_current === 10);
ok("clamp saved equals full churn revenue", clamped.revenue_saved_monthly === 10);
ok("clamp zero cost invest", clamped.verdict === "invest_csat");

// sensitivity actually moves the result (1 vs 2 vs 4 per 10pt)
const sens1 = csatRoiFit({ ...base, churn_sensitivity_pct: 1 });
ok("sens1 drop 1.4", sens1.churn_rate_drop_pct === 1.4);
ok("sens1 saved r2(24500*0.014)", sens1.revenue_saved_monthly === 343);
ok("sens1 fix_top_tickets", sens1.verdict === "fix_top_tickets");
const sens4 = csatRoiFit({ ...base, churn_sensitivity_pct: 4 });
ok("sens4 churn at target max(0, -3.2) = 0", sens4.churn_rate_at_target_pct === 0);
ok("sens4 saved 1225", sens4.revenue_saved_monthly === 1225);
ok("sens4 roi r2(1225/550)=2.23", sens4.roi_multiple === 2.23);
ok("sens4 invest_csat", sens4.verdict === "invest_csat");

// fractional rounding fixture: customers 373, arpu 17.33 -> MRR 6463.09;
// gain 12.75 -> drop r2(2.23125) = 2.23; churn 4.6% -> 2.37%;
// churn revenue 297.30 -> 153.18; saved 144.12; annual 1729.44;
// cost 111.10; net 33.02; roi 1.30 -> fix_top_tickets
const rounding = csatRoiFit({ customers: 373, arpu_usd: 17.33, csat_now_pct: 61.5, csat_target_pct: 74.25, survey_program_cost_usd: 33.33, fix_budget_usd_monthly: 77.77, churn_sensitivity_pct: 1.75, churn_now_pct: 4.6 });
ok("rounding gain 12.75", rounding.csat_gain_pts === 12.75);
ok("rounding drop 2.23", rounding.churn_rate_drop_pct === 2.23);
ok("rounding target rate 2.37", rounding.churn_rate_at_target_pct === 2.37);
ok("rounding churn current 297.35", rounding.churn_revenue_at_current === 297.35);
ok("rounding churn at target 153.2", rounding.churn_revenue_at_target === 153.2);
ok("rounding saved 144.15", rounding.revenue_saved_monthly === 144.15);
ok("rounding annual 1729.8", rounding.revenue_saved_annual === 1729.8);
ok("rounding cost 111.1", rounding.total_cost_monthly === 111.1);
ok("rounding net 33.05", rounding.net_benefit_monthly === 33.05);
ok("rounding roi 1.3", rounding.roi_multiple === 1.3);
ok("rounding verdict fix_top_tickets", rounding.verdict === "fix_top_tickets");

// determinism: same input, identical output twice
ok("deterministic", JSON.stringify(await csatRoiFitTool.run(base)) === JSON.stringify(await csatRoiFitTool.run(base)));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(csatRoiFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in csatRoiFitTool.outputExample));
ok("schema keys match example", schemaKeys.length === Object.keys(csatRoiFitTool.outputExample).length);
ok("outputExample numbers are numbers", ["csat_gain_pts", "churn_rate_drop_pct", "churn_rate_at_target_pct", "churn_revenue_at_current", "churn_revenue_at_target", "revenue_saved_monthly", "revenue_saved_annual", "total_cost_monthly", "net_benefit_monthly", "roi_multiple"].every((k) => typeof csatRoiFitTool.outputExample[k] === "number"));
const exampleRun = await csatRoiFitTool.run(csatRoiFitTool.validate(csatRoiFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === csatRoiFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("money_note cfo tone", exampleRun.money_note.startsWith("csat roi fit:"));
ok("verdicts all in copy", ["invest_csat", "fix_top_tickets", "csat_healthy"].every((v) => csatRoiFitTool.description.includes(v)));

// money fields rounded to 2 decimals on a messy input
const messy = csatRoiFit({ customers: 7, arpu_usd: 3.33, csat_now_pct: 50.5, csat_target_pct: 61.11, survey_program_cost_usd: 1.234, fix_budget_usd_monthly: 2.678, churn_sensitivity_pct: 3.333, churn_now_pct: 7.777 });
const moneyFields = ["churn_revenue_at_current", "churn_revenue_at_target", "revenue_saved_monthly", "revenue_saved_annual", "total_cost_monthly", "net_benefit_monthly", "roi_multiple"];
ok("messy fields all r2-rounded", moneyFields.every((k) => Math.round(messy[k] * 100) === messy[k] * 100));
ok("messy net = saved - cost r2", messy.net_benefit_monthly === Math.round((messy.revenue_saved_monthly - messy.total_cost_monthly) * 100) / 100);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
