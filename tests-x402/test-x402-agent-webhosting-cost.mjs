// tests-x402/test-x402-agent-webhosting-cost.mjs — offline checks for x402-agent-webhosting-cost
import { webhostingCostTool } from "../api/_lib/x402tools/x402-agent-webhosting-cost.mjs";

const t = webhostingCostTool;
const base = {"sites": 5, "plan_monthly_usd": 30, "cpu_used_pct": 15};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-webhosting-cost");
ok("path", t.path === "/api/x402/x402-agent-webhosting-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-webhosting-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 30", res.total_monthly_usd === 30);
ok("per site 6", res.per_site_usd === 6);
ok("headroom 85", res.headroom_pct === 85);
ok("downgrade verdict", res.verdict === "downgrade_tier");
ok("upgrade verdict", t.run({...t.validate({...base, cpu_used_pct: 85}).value}).verdict === "upgrade_tier");
ok("healthy verdict", t.run({...t.validate({...base, cpu_used_pct: 50}).value}).verdict === "hosting_healthy");
ok("invalid rejected", !t.validate({sites: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
