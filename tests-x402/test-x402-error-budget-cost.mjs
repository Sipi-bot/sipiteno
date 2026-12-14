// tests-x402/test-x402-error-budget-cost.mjs — offline checks for x402-error-budget-cost
import { errorBudgetCostTool } from "../api/_lib/x402tools/x402-error-budget-cost.mjs";

const t = errorBudgetCostTool;
const base = {"calls_per_month": 200000, "cost_per_call_usd": 0.004, "errors_per_1000": 3.5, "downtime_minutes": 15, "cost_per_downtime_minute_usd": 50, "budget_monthly_usd": 900};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-error-budget-cost");
ok("path", t.path === "/api/x402/x402-error-budget-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-error-budget-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("burn pct 83.64", res.budget_burn_pct === 83.64);
ok("total 752.8", res.total_incident_cost_usd === 752.8);
ok("verdict warn", res.verdict === "burn_warning");
ok("burn_budget verdict", t.run({...t.validate({...base, downtime_minutes: 60}).value}).verdict === "burn_budget");
ok("healthy verdict", t.run({...t.validate({...base, downtime_minutes: 0}).value}).verdict === "budget_healthy");
ok("invalid rejected", !t.validate({calls_per_month: 'x'}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
