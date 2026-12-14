// tests-x402/test-x402-agent-recruiting-cost.mjs — offline checks for x402-agent-recruiting-cost
import { recruitingCostTool } from "../api/_lib/x402tools/x402-agent-recruiting-cost.mjs";

const t = recruitingCostTool;
const base = {"seats": 4, "hires_per_month": 6, "seat_cost_usd": 170, "ignored_pct": 70, "recruiter_hours_per_hire": 20, "hourly_rate_usd": 35};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-recruiting-cost");
ok("path", t.path === "/api/x402/x402-agent-recruiting-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-recruiting-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 680", res.seat_total_usd === 680);
ok("labor 4200", res.sourcing_labor_usd === 4200);
ok("ignored 2940", res.ignored_waste_usd === 2940);
ok("total 4880", res.total_monthly_usd === 4880);
ok("per hire 813.33", res.per_hire_usd === 813.33);
ok("rewrite verdict", res.verdict === "rewrite_outreach");
ok("drop seats verdict", t.run({...t.validate({...base, ignored_pct: 20, hires_per_month: 1, seats: 60}).value}).verdict === "drop_recruiter_seats");
ok("healthy verdict", t.run({...t.validate({...base, ignored_pct: 30, hires_per_month: 30}).value}).verdict === "hiring_healthy");
ok("invalid rejected", !t.validate({seats: 1, hires_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
