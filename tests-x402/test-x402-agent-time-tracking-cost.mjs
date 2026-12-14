// tests-x402/test-x402-agent-time-tracking-cost.mjs — offline checks for x402-agent-time-tracking-cost
import { timeTrackingCostTool } from "../api/_lib/x402tools/x402-agent-time-tracking-cost.mjs";

const t = timeTrackingCostTool;
const base = {"tracked_hours": 600, "hourly_rate_usd": 75, "billable_pct": 65, "unbilled_pct": 22};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-time-tracking-cost");
ok("path", t.path === "/api/x402/x402-agent-time-tracking-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-time-tracking-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("billable 390", res.billable_hours === 390);
ok("leaked 85.8", res.leaked_hours === 85.8);
ok("leaked 6435", res.leaked_usd === 6435);
ok("bill weekly verdict", res.verdict === "bill_weekly");
ok("prune verdict", t.run({...t.validate({...base, unbilled_pct: 10, billable_pct: 40}).value}).verdict === "prune_nonbillable");
ok("healthy verdict", t.run({...t.validate({...base, unbilled_pct: 10}).value}).verdict === "time_healthy");
ok("invalid rejected", !t.validate({tracked_hours: 0, hourly_rate_usd: 1}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
