// tests-x402/test-x402-agent-approval-lag-cost.mjs — offline checks
import { approvalLagTool } from "../api/_lib/x402tools/x402-agent-approval-lag-cost.mjs";

const t = approvalLagTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-approval-lag-cost");
ok("path", t.path === "/api/x402/x402-agent-approval-lag-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-agent-approval-lag-cost") && t.description.length <= 500);
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("hours 75", res.operator_hours_monthly === 75);
ok("operator 3750", res.operator_cost_usd === 3750);
ok("breaches 30", res.sla_breaches === 30);
ok("breach cost 750", res.breach_cost_usd === 750);
ok("total 4500", res.total_cost_usd === 4500);
ok("autonomy verdict", res.verdict === "raise_autonomy");
ok("batch verdict", t.run({ ...t.validate({ approvals_monthly: 300, avg_wait_min: 2, operator_hourly_usd: 25 }).value }).verdict === "batch_approvals");
ok("healthy verdict", t.run({ ...t.validate({ approvals_monthly: 20, avg_wait_min: 2 }).value }).verdict === "approval_healthy");
ok("invalid", "!t.validate({ approvals_monthly: 1, avg_wait_min: -1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
