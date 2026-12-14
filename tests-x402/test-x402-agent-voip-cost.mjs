// tests-x402/test-x402-agent-voip-cost.mjs — offline checks for x402-agent-voip-cost
import { voipCostTool } from "../api/_lib/x402tools/x402-agent-voip-cost.mjs";

const t = voipCostTool;
const base = {"seats": 20, "active_callers": 6, "seat_cost_usd": 25, "unused_numbers": 4, "number_cost_usd": 5};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-voip-cost");
ok("path", t.path === "/api/x402/x402-agent-voip-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-voip-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 500", res.seat_total_usd === 500);
ok("inactive 14", res.inactive_seats === 14);
ok("waste 350", res.inactive_waste_usd === 350);
ok("numbers 20", res.number_total_usd === 20);
ok("total 520", res.total_monthly_usd === 520);
ok("per caller 86.67", res.per_active_caller_usd === 86.67);
ok("drop verdict", res.verdict === "drop_idle_seats");
ok("purge verdict", t.run({...t.validate({...base, seats: 12, active_callers: 10, unused_numbers: 12}).value}).verdict === "purge_numbers");
ok("healthy verdict", t.run({...t.validate({...base, seats: 7, active_callers: 6}).value}).verdict === "voip_healthy");
ok("invalid rejected", !t.validate({seats: 0, active_callers: 1}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
