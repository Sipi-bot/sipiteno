// tests-x402/test-payroll-run-cost.mjs — offline checks for x402-payroll-run-cost
import { payrollRunCost, payrollVerdict, payrollRunCostTool } from "../api/_lib/x402tools/x402-payroll-run-cost.mjs";

const base = {
  employees: 12,
  payroll_runs_per_month: 2,
  manual_minutes_per_run: 90,
  admin_hourly_usd: 38,
  saas_cost_per_run_usd: 20,
  agent_run_cost_usd: 2,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", payrollRunCostTool.slug === "x402-payroll-run-cost");
ok("path", payrollRunCostTool.path === "/api/x402/x402-payroll-run-cost");
ok("method", payrollRunCostTool.method === "GET");
ok("priceAtomic", payrollRunCostTool.priceAtomic === 2000);
ok("priceLabel", payrollRunCostTool.priceLabel === "0.002");
ok("serviceName", payrollRunCostTool.serviceName === "Sipiteno Payroll Run Cost");
ok("tags", Array.isArray(payrollRunCostTool.tags) && payrollRunCostTool.tags.includes("agent-tools"));
ok("description length <= 500", payrollRunCostTool.description.length <= 500);
ok("description has slug", payrollRunCostTool.description.includes("x402-payroll-run-cost"));
ok("exampleQuery all strings", Object.values(payrollRunCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing employees", payrollRunCostTool.validate({}).error === "EMPLOYEES_REQUIRED");
ok("blank employees", payrollRunCostTool.validate({ employees: " " }).error === "EMPLOYEES_REQUIRED");
ok("employees zero", payrollRunCostTool.validate({ ...base, employees: 0 }).error === "EMPLOYEES_INVALID (INTEGER >= 1)");
ok("employees negative", payrollRunCostTool.validate({ ...base, employees: -3 }).error === "EMPLOYEES_INVALID (INTEGER >= 1)");
ok("employees non-integer", payrollRunCostTool.validate({ ...base, employees: 2.5 }).error === "EMPLOYEES_INVALID (INTEGER >= 1)");
ok("missing runs", payrollRunCostTool.validate({ employees: 12 }).error === "PAYROLL_RUNS_PER_MONTH_REQUIRED");
ok("runs zero", payrollRunCostTool.validate({ ...base, payroll_runs_per_month: 0 }).error === "PAYROLL_RUNS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("runs non-integer", payrollRunCostTool.validate({ ...base, payroll_runs_per_month: 1.5 }).error === "PAYROLL_RUNS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("minutes zero", payrollRunCostTool.validate({ ...base, manual_minutes_per_run: 0 }).error === "MANUAL_MINUTES_PER_RUN_INVALID (POSITIVE NUMBER)");
ok("minutes negative", payrollRunCostTool.validate({ ...base, manual_minutes_per_run: -90 }).error === "MANUAL_MINUTES_PER_RUN_INVALID (POSITIVE NUMBER)");
ok("hourly zero", payrollRunCostTool.validate({ ...base, admin_hourly_usd: 0 }).error === "ADMIN_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("hourly negative", payrollRunCostTool.validate({ ...base, admin_hourly_usd: -38 }).error === "ADMIN_HOURLY_USD_INVALID (POSITIVE NUMBER)");
ok("saas negative", payrollRunCostTool.validate({ ...base, saas_cost_per_run_usd: -1 }).error === "SAAS_COST_PER_RUN_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("agent negative", payrollRunCostTool.validate({ ...base, agent_run_cost_usd: -1 }).error === "AGENT_RUN_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", payrollRunCostTool.validate(base).ok === true);
ok("strings coerced", payrollRunCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.employees === 12);

// defaults
const defaults = payrollRunCostTool.validate({ employees: "12", payroll_runs_per_month: "2", manual_minutes_per_run: "90", admin_hourly_usd: "38" }).value;
ok("default saas cost 20", defaults.saas_cost_per_run_usd === 20);
ok("default agent cost 2", defaults.agent_run_cost_usd === 2);

// hand fixture: 2*90/60*38 = 114 manual; saas 40+57=97; agent 4+11.4=15.40
const r = payrollRunCost(base);
ok("manual_cost 114", r.manual_cost === 114);
ok("saas_total 97", r.saas_total === 97);
ok("agent_total 15.4", r.agent_total === 15.4);
ok("best 15.4", r.best === 15.4);
ok("saving 98.6", r.saving === 98.6);
ok("per_run_best 7.7", r.per_run_best === 7.7);
ok("fixture verdict run_payroll_by_agent", r.verdict === "run_payroll_by_agent");
ok("headline mentions save", r.headline.includes("98.60"));
ok("money_note vendor voice", r.money_note.includes("payroll cost") && r.money_note.includes("agent lane"));

// rounding fixture: 2*100/60*38 = 126.67; saas 40+63.33=103.33; agent 4+12.67=16.67
const round = payrollRunCost({ ...base, manual_minutes_per_run: 100 });
ok("round manual 126.67", round.manual_cost === 126.67);
ok("round saas 103.33", round.saas_total === 103.33);
ok("round agent 16.67", round.agent_total === 16.67);
ok("round saving 110", round.saving === 110);

// keep_saas branch: agent cost 50 -> agent 111.40 vs saas 97
const saas = payrollRunCost({ ...base, agent_run_cost_usd: 50 });
ok("keep_saas verdict", saas.verdict === "keep_saas");
ok("keep_saas headline", saas.headline.includes("keep_saas"));

// stay_manual branch: 10-min runs, agent cost 30 -> manual 12.67 cheapest
const manual = payrollRunCost({ ...base, manual_minutes_per_run: 10, agent_run_cost_usd: 30 });
ok("stay_manual verdict", manual.verdict === "stay_manual");
ok("stay_manual manual cheapest", manual.best === manual.manual_cost);

// verdict boundaries
ok("agent tie not agent", payrollVerdict(50, 60, 60) === "stay_manual");
ok("saas tie keep_saas", payrollVerdict(100, 60, 60) === "keep_saas");
ok("all tie stay_manual", payrollVerdict(60, 60, 60) === "stay_manual");
ok("agent strict cheapest", payrollVerdict(114, 97, 15.4) === "run_payroll_by_agent");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(payrollRunCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in payrollRunCostTool.outputExample));
ok("outputExample numbers are numbers", ["employees", "manual_cost", "saas_total", "agent_total", "best", "saving", "per_run_best"].every((k) => typeof payrollRunCostTool.outputExample[k] === "number"));
const exampleRun = await payrollRunCostTool.run(payrollRunCostTool.validate(payrollRunCostTool.exampleQuery).value);
ok("example run matches outputExample", ["employees", "manual_cost", "saas_total", "agent_total", "best", "saving", "per_run_best", "verdict"].every((k) => exampleRun[k] === payrollRunCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
