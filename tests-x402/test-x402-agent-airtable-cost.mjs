// tests-x402/test-x402-agent-airtable-cost.mjs — offline checks for x402-agent-airtable-cost
import { airtableCostTool } from "../api/_lib/x402tools/x402-agent-airtable-cost.mjs";

const t = airtableCostTool;
const base = { bases: 12, seats: 25, api_calls_monthly: 120000 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-airtable-cost");
ok("path", t.path === "/api/x402/x402-agent-airtable-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-airtable-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 500", res.seat_cost_usd === 500);
ok("overage 14", res.api_overage_usd === 14);
ok("total 514", res.total_monthly_usd === 514);
ok("seat waste 200", res.seat_waste_usd === 200);
ok("cut verdict", res.verdict === "cut_seats");
ok("batch verdict", t.run({ ...t.validate({ ...base, api_calls_monthly: 1000000 }).value }).verdict === "batch_api_calls");
ok("healthy verdict", t.run({ ...t.validate({ ...base, active_seats_pct: 95 }).value }).verdict === "airtable_healthy");
ok("invalid rejected", "!t.validate({ seats: 0 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
