// tests-x402/test-x402-agent-slack-cost.mjs — offline checks for x402-agent-slack-cost
import { slackCostTool } from "../api/_lib/x402tools/x402-agent-slack-cost.mjs";

const t = slackCostTool;
const base = {"seats": 50, "active_users": 30, "seat_cost_usd": 8};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-slack-cost");
ok("path", t.path === "/api/x402/x402-agent-slack-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-slack-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 400", res.total_monthly_usd === 400);
ok("idle 20", res.idle_seats === 20);
ok("waste 160", res.idle_waste_usd === 160);
ok("idle pct 40", res.idle_pct === 40);
ok("per user 13.33", res.per_active_user_usd === 13.33);
ok("revoke verdict", res.verdict === "revoke_seats");
ok("guest verdict", t.run({...t.validate({...base, seats: 40}).value}).verdict === "audit_guests");
ok("healthy verdict", t.run({...t.validate({...base, seats: 30}).value}).verdict === "slack_healthy");
ok("invalid rejected", !t.validate({seats: 5, active_users: 6}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
