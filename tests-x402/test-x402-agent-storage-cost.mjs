// tests-x402/test-x402-agent-storage-cost.mjs — offline checks for x402-agent-storage-cost
import { storageCostTool } from "../api/_lib/x402tools/x402-agent-storage-cost.mjs";

const t = storageCostTool;
const base = {"seats": 25, "active_users": 9, "seat_cost_usd": 15, "stale_files_pct": 45, "storage_gb": 500, "per_gb_usd": 0.01};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-storage-cost");
ok("path", t.path === "/api/x402/x402-agent-storage-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-storage-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 375", res.seat_total_usd === 375);
ok("inactive 16/240", res.inactive_seats === 16 && res.inactive_waste_usd === 240);
ok("storage 5", res.storage_cost_usd === 5);
ok("stale 2.25", res.stale_cost_usd === 2.25);
ok("total 380", res.total_monthly_usd === 380);
ok("per active 42.22", res.per_active_seat_usd === 42.22);
ok("downgrade verdict", res.verdict === "downgrade_plan");
ok("dedupe verdict", t.run({...t.validate({...base, seats: 10, stale_files_pct: 70}).value}).verdict === "dedupe_files");
ok("healthy verdict", t.run({...t.validate({...base, seats: 10}).value}).verdict === "storage_healthy");
ok("invalid rejected", !t.validate({seats: 0, active_users: 1}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
