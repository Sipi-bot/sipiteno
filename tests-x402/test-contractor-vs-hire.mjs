// tests-x402/test-contractor-vs-hire.mjs — offline checks for x402-contractor-vs-hire
import { contractorVsHire, hireVerdict, contractorVsHireTool } from "../api/_lib/x402tools/x402-contractor-vs-hire.mjs";

const base = {
  monthly_hours: 100,
  contractor_hourly_usd: 55,
  employee_monthly_salary_usd: 6000,
  benefits_overhead_pct: 30,
  util_pct: 80,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", contractorVsHireTool.slug === "x402-contractor-vs-hire");
ok("path", contractorVsHireTool.path === "/api/x402/x402-contractor-vs-hire");
ok("priceAtomic", contractorVsHireTool.priceAtomic === 2000);
ok("priceLabel", contractorVsHireTool.priceLabel === "0.002");
ok("description length <= 500", contractorVsHireTool.description.length <= 500);
ok("description has slug", contractorVsHireTool.description.includes("x402-contractor-vs-hire"));
ok("required trio", contractorVsHireTool.required.length === 3 && contractorVsHireTool.required.join(",") === "monthly_hours,contractor_hourly_usd,employee_monthly_salary_usd");
ok("exampleQuery all strings", Object.values(contractorVsHireTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing hours", contractorVsHireTool.validate({}).error === "MONTHLY_HOURS_REQUIRED");
ok("blank hours", contractorVsHireTool.validate({ monthly_hours: " " }).error === "MONTHLY_HOURS_REQUIRED");
ok("zero hours", contractorVsHireTool.validate({ ...base, monthly_hours: 0 }).error === "MONTHLY_HOURS_INVALID (NUMBER > 0)");
ok("negative hours", contractorVsHireTool.validate({ ...base, monthly_hours: -10 }).error === "MONTHLY_HOURS_INVALID (NUMBER > 0)");
ok("missing rate", contractorVsHireTool.validate({ monthly_hours: "100" }).error === "CONTRACTOR_HOURLY_USD_REQUIRED");
ok("zero rate", contractorVsHireTool.validate({ ...base, contractor_hourly_usd: 0 }).error === "CONTRACTOR_HOURLY_USD_INVALID (NUMBER > 0)");
ok("missing salary", contractorVsHireTool.validate({ monthly_hours: "100", contractor_hourly_usd: "55" }).error === "EMPLOYEE_MONTHLY_SALARY_USD_REQUIRED");
ok("zero salary", contractorVsHireTool.validate({ ...base, employee_monthly_salary_usd: 0 }).error === "EMPLOYEE_MONTHLY_SALARY_USD_INVALID (NUMBER > 0)");
ok("benefits > 100", contractorVsHireTool.validate({ ...base, benefits_overhead_pct: 120 }).error === "BENEFITS_OVERHEAD_PCT_INVALID (NUMBER 0-100)");
ok("benefits negative", contractorVsHireTool.validate({ ...base, benefits_overhead_pct: -5 }).error === "BENEFITS_OVERHEAD_PCT_INVALID (NUMBER 0-100)");
ok("util > 100", contractorVsHireTool.validate({ ...base, util_pct: 150 }).error === "UTIL_PCT_INVALID (NUMBER 0-100)");
ok("util negative", contractorVsHireTool.validate({ ...base, util_pct: -1 }).error === "UTIL_PCT_INVALID (NUMBER 0-100)");
ok("valid passes", contractorVsHireTool.validate(base).ok === true);
ok("strings coerced", contractorVsHireTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_hours === 100);

// defaults
const defaults = contractorVsHireTool.validate({ monthly_hours: "100", contractor_hourly_usd: "55", employee_monthly_salary_usd: "6000" }).value;
ok("default benefits 30", defaults.benefits_overhead_pct === 30);
ok("default util 80", defaults.util_pct === 80);

// hand fixture: 100h*55 = 5500; 6000*1.3 = 7800; 7800/128 = 60.9375; breakeven 7800/55 = 141.8
const r = contractorVsHire(base);
ok("contractor_cost 5500", r.contractor_cost === 5500);
ok("employee_cost 7800", r.employee_cost === 7800);
ok("employee_effective_hourly 60.9375", r.employee_effective_hourly === 60.9375);
ok("breakeven_hours 141.8", r.breakeven_hours === 141.8);
ok("fixture verdict revisit_quarterly", r.verdict === "revisit_quarterly");
ok("headline mentions 141.8h", r.headline.includes("141.8h"));
ok("money_note gray zone", r.money_note.includes("gray zone"));

// all three verdicts
const hire = contractorVsHire({ ...base, monthly_hours: 150 });
ok("hire verdict", hire.verdict === "hire_employee");
ok("hire headline past breakeven", hire.headline.includes("past it"));
const stay = contractorVsHire({ ...base, monthly_hours: 60 });
ok("stay verdict", stay.verdict === "stay_contractor");
ok("stay money_note fixed cost", stay.money_note.includes("fixed cost"));
// hire needs volume too: 141.8h but monthly_hours < 120 stays gray zone
const lowVolume = contractorVsHire({ ...base, monthly_hours: 130 });
ok("breakeven hours but revisit when < 120h", lowVolume.verdict === "revisit_quarterly");

// verdict boundaries via pure helper
ok("helper hire at breakeven", hireVerdict(141.8, 141.8, 150) === "hire_employee");
ok("helper hire needs 120h", hireVerdict(150, 141.8, 119) === "revisit_quarterly");
ok("helper stay boundary 0.6x", hireVerdict(85.07, 141.8, 200) === "stay_contractor");
ok("helper gray at 0.6x", hireVerdict(85.1, 141.8, 200) === "revisit_quarterly");

// rounding: breakeven r1, costs r2, effective hourly r4
const odd = contractorVsHire({ monthly_hours: 37.5, contractor_hourly_usd: 41.33, employee_monthly_salary_usd: 4875.5, benefits_overhead_pct: 27.5, util_pct: 65 });
ok("breakeven is r1", odd.breakeven_hours === Math.round((4875.5 * 1.275) / 41.33 * 10) / 10);
ok("contractor_cost is r2", odd.contractor_cost === Math.round(37.5 * 41.33 * 100) / 100);
ok("effective hourly is r4 (from r2 cost)", odd.employee_effective_hourly === Math.round(Math.round((4875.5 * 1.275) * 100) / 100 / Math.max(1, 160 * 0.65) * 10000) / 10000);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(contractorVsHireTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in contractorVsHireTool.outputExample));
ok("outputExample numbers are numbers", ["contractor_cost", "employee_cost", "employee_effective_hourly", "breakeven_hours"].every((k) => typeof contractorVsHireTool.outputExample[k] === "number"));
const exampleRun = await contractorVsHireTool.run(contractorVsHireTool.validate(contractorVsHireTool.exampleQuery).value);
ok("example run matches outputExample", ["contractor_cost", "employee_cost", "employee_effective_hourly", "breakeven_hours", "verdict"].every((k) => exampleRun[k] === contractorVsHireTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
