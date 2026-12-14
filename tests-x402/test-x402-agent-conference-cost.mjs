// tests-x402/test-x402-agent-conference-cost.mjs — offline checks for x402-agent-conference-cost
import { conferenceCostTool } from "../api/_lib/x402tools/x402-agent-conference-cost.mjs";

const t = conferenceCostTool;
const base = {"events_per_month": 1, "tickets_per_event": 4, "price_per_ticket_usd": 800, "booth_cost_usd": 5000, "no_show_pct": 30};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-conference-cost");
ok("path", t.path === "/api/x402/x402-agent-conference-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-conference-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("tickets 3200", res.ticket_cost_usd === 3200);
ok("booth 5000", res.booth_monthly_usd === 5000);
ok("attendees 3", res.attendees === 3);
ok("noshow 960", res.no_show_waste_usd === 960);
ok("per attendee 2733.33", res.per_attendee_usd === 2733.33);
ok("total 8200", res.total_monthly_usd === 8200);
ok("trim verdict", res.verdict === "trim_sponsorship");
ok("sell verdict", t.run({...t.validate({...base, no_show_pct: 10}).value}).verdict === "sell_internals");
ok("healthy verdict", t.run({...t.validate({...base, no_show_pct: 10, booth_cost_usd: 0}).value}).verdict === "conference_healthy");
ok("invalid rejected", !t.validate({events_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
