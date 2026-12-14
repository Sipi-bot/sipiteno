// tests-x402/test-x402-agent-secrets-cost.mjs — offline checks for x402-agent-secrets-cost
import { secretsCostTool } from "../api/_lib/x402tools/x402-agent-secrets-cost.mjs";

const t = secretsCostTool;
const base = {"secrets_count": 250, "team_members": 8, "seat_cost_usd": 8, "rotation_hours": 3, "hourly_rate_usd": 85};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-secrets-cost");
ok("path", t.path === "/api/x402/x402-agent-secrets-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-secrets-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("seats 64", res.seat_cost_usd === 64);
ok("manual 255", res.manual_rotation_cost_usd === 255);
ok("total 319", res.total_monthly_usd === 319);
ok("automate", res.verdict === "automate_rotation");
ok("healthy verdict", t.run({...t.validate({...base, rotation_hours: 1}).value}).verdict === "secrets_healthy");
ok("invalid rejected", !t.validate({team_members: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
