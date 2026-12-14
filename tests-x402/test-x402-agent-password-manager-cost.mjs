// tests-x402/test-x402-agent-password-manager-cost.mjs — offline checks for x402-agent-password-manager-cost
import { passwordManagerCostTool } from "../api/_lib/x402tools/x402-agent-password-manager-cost.mjs";

const t = passwordManagerCostTool;
const base = {"seats": 50, "active_users": 22, "seat_cost_usd": 5};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-password-manager-cost");
ok("path", t.path === "/api/x402/x402-agent-password-manager-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-password-manager-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 250", res.total_monthly_usd === 250);
ok("idle 28", res.idle_seats === 28);
ok("waste 140", res.idle_waste_usd === 140);
ok("per user 11.36", res.per_active_user_usd === 11.36);
ok("revoke verdict", res.verdict === "revoke_seats");
ok("family verdict", t.run({...t.validate({...base, seats: 8, active_users: 8, seat_cost_usd: 10}).value}).verdict === "family_arbitrage");
ok("healthy verdict", t.run({...t.validate({...base, seats: 24}).value}).verdict === "vault_healthy");
ok("invalid rejected", !t.validate({seats: 5, active_users: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
