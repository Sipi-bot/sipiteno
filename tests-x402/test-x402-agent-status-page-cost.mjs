// tests-x402/test-x402-agent-status-page-cost.mjs — offline checks for x402-agent-status-page-cost
import { statusPageCostTool } from "../api/_lib/x402tools/x402-agent-status-page-cost.mjs";

const t = statusPageCostTool;
const base = {"incidents_per_month": 12, "subscribers": 1200, "platform_monthly_usd": 99, "notify_minutes": 8, "hourly_rate_usd": 60};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-status-page-cost");
ok("path", t.path === "/api/x402/x402-agent-status-page-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-status-page-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("comms 1.6", res.comms_hours === 1.6);
ok("comms cost 96", res.comms_cost_usd === 96);
ok("total 195", res.total_monthly_usd === 195);
ok("per incident 16.25", res.per_incident_usd === 16.25);
ok("healthy", res.verdict === "status_healthy");
ok("templates verdict", t.run({...t.validate({...base, incidents_per_month: 60}).value}).verdict === "template_updates");
ok("invalid rejected", !t.validate({incidents_per_month: -1}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
