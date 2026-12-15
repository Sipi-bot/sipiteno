// tests-x402/test-x402-agent-lambda-cost.mjs — offline checks for x402-agent-lambda-cost
import { lambdaCostTool } from "../api/_lib/x402tools/x402-agent-lambda-cost.mjs";

const t = lambdaCostTool;
const base = {"invocations_monthly": 5000000, "memory_mb": 1024, "avg_duration_ms": 300, "memory_used_pct": 40};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-lambda-cost");
ok("path", t.path === "/api/x402/x402-agent-lambda-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-lambda-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("compute 25", res.compute_cost_usd === 25);
ok("requests 1", res.requests_cost_usd === 1);
ok("total 26", res.total_monthly_usd === 26);
ok("savings 15", res.potential_savings_usd === 15);
ok("rightsize verdict", res.verdict === "right_size_memory");
ok("trim verdict", t.run({...t.validate({...base, memory_used_pct: 80, avg_duration_ms: 1500}).value}).verdict === "trim_duration");
ok("healthy verdict", t.run({...t.validate({...base, memory_used_pct: 80}).value}).verdict === "lambda_healthy");
ok("invalid rejected", !t.validate({invocations_monthly: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
