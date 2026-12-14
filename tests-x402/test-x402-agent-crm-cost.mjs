// tests-x402/test-x402-agent-crm-cost.mjs — offline checks for x402-agent-crm-cost
import { crmCostTool } from "../api/_lib/x402tools/x402-agent-crm-cost.mjs";

const t = crmCostTool;
const base = {"seats": 12, "active_sellers": 5, "seat_cost_usd": 100, "stale_contacts_pct": 40, "cleanup_hours": 10, "hourly_rate_usd": 40};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-crm-cost");
ok("path", t.path === "/api/x402/x402-agent-crm-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-crm-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 1200", res.seat_total_usd === 1200);
ok("inactive 7/700", res.inactive_seats === 7 && res.inactive_waste_usd === 700);
ok("cleanup 400", res.cleanup_cost_usd === 400);
ok("total 1600", res.total_monthly_usd === 1600);
ok("per active 320", res.per_active_seat_usd === 320);
ok("consolidate verdict", res.verdict === "consolidate_seats");
ok("clean verdict", t.run({...t.validate({...base, seats: 6, stale_contacts_pct: 60}).value}).verdict === "clean_db");
ok("healthy verdict", t.run({...t.validate({...base, seats: 6, stale_contacts_pct: 30}).value}).verdict === "crm_healthy");
ok("invalid rejected", !t.validate({seats: 0, active_sellers: 1}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
