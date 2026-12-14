// tests-x402/test-x402-agent-workspace-cost.mjs — offline checks for x402-agent-workspace-cost
import { workspaceCostTool } from "../api/_lib/x402tools/x402-agent-workspace-cost.mjs";

const t = workspaceCostTool;
const base = {"seats": 30, "active_users": 12, "seat_cost_usd": 12};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-workspace-cost");
ok("path", t.path === "/api/x402/x402-agent-workspace-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-workspace-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 360", res.seat_total_usd === 360);
ok("inactive 18", res.inactive_seats === 18);
ok("reclaim 216", res.reclaim_savings_usd === 216);
ok("per active 30", res.per_active_seat_usd === 30);
ok("reclaim verdict", res.verdict === "reclaim_licenses");
ok("trim verdict", t.run({...t.validate({...base, seats: 14}).value}).verdict === "trim_pairs");
ok("healthy verdict", t.run({...t.validate({...base, seats: 12}).value}).verdict === "workspace_healthy");
ok("invalid rejected", !t.validate({seats: 0, active_users: 1}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
