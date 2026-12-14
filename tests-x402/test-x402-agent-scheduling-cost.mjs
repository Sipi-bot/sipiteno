// tests-x402/test-x402-agent-scheduling-cost.mjs — offline checks for x402-agent-scheduling-cost
import { schedulingCostTool } from "../api/_lib/x402tools/x402-agent-scheduling-cost.mjs";

const t = schedulingCostTool;
const base = {"meetings_per_month": 60, "value_per_meeting_usd": 250, "platform_monthly_usd": 12, "no_show_pct": 15, "human_minutes": 10, "hourly_rate_usd": 40};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-scheduling-cost");
ok("path", t.path === "/api/x402/x402-agent-scheduling-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-scheduling-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("human 400", res.human_cost_usd === 400);
ok("total 412", res.total_monthly_usd === 412);
ok("no shows 9", res.no_shows === 9);
ok("roi 30.95", res.roi_multiple === 30.95);
ok("scale", res.verdict === "scale_bookings");
ok("reminders verdict", t.run({...t.validate({...base, value_per_meeting_usd: 10}).value}).verdict === "add_reminders");
ok("invalid rejected", !t.validate({meetings_per_month: 'x'}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
