// tests-x402/test-x402-agent-database-cost.mjs — offline checks for x402-agent-database-cost
import { databaseCostTool } from "../api/_lib/x402tools/x402-agent-database-cost.mjs";

const t = databaseCostTool;
const base = { prod_compute_hours: 730, branches_always_on: 8 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-database-cost");
ok("path", t.path === "/api/x402/x402-agent-database-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-database-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("prod 36.5", res.prod_cost_usd === 36.5);
ok("branch 87.6", res.branch_cost_usd === 87.6);
ok("storage 17.5", res.storage_cost_usd === 17.5);
ok("total 141.6", res.total_monthly_usd === 141.6);
ok("suspend verdict", res.verdict === "suspend_branches");
ok("downsize verdict", t.run({ ...t.validate({ ...base, branches_always_on: 1, compute_per_hour_usd: 0.5, storage_gb: 10 }).value }).verdict === "downsize_compute");
ok("healthy verdict", t.run({ ...t.validate({ ...base, branches_always_on: 1 }).value }).verdict === "db_healthy");
ok("invalid rejected", "!t.validate({ prod_compute_hours: 10, branches_always_on: -1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
