// tests-x402/test-x402-agent-helpdesk-cost.mjs — offline checks for x402-agent-helpdesk-cost
import { helpdeskCostTool } from "../api/_lib/x402tools/x402-agent-helpdesk-cost.mjs";

const t = helpdeskCostTool;
const base = {"tickets_per_month": 800, "seats": 5, "seat_cost_usd": 19, "deflection_pct": 30, "minutes_per_ticket": 12, "hourly_rate_usd": 35};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-helpdesk-cost");
ok("path", t.path === "/api/x402/x402-agent-helpdesk-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-helpdesk-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("handled 560", res.handled_tickets === 560);
ok("labor 3920", res.labor_cost_usd === 3920);
ok("total 4015", res.total_monthly_usd === 4015);
ok("per ticket 5.02", res.per_ticket_usd === 5.02);
ok("deflect", res.verdict === "deflect_more");
ok("healthy verdict", t.run({...t.validate({...base, tickets_per_month: 40, seats: 1}).value}).verdict === "helpdesk_healthy");
ok("invalid rejected", !t.validate({tickets_per_month: 'x'}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
