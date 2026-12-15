// tests-x402/test-x402-agent-api-gateway-cost.mjs — offline checks for x402-agent-api-gateway-cost
import { apiGatewayCostTool } from "../api/_lib/x402tools/x402-agent-api-gateway-cost.mjs";

const t = apiGatewayCostTool;
const base = {"calls_monthly": 2000000, "price_per_million_usd": 3.5, "unauth_pct": 55};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-api-gateway-cost");
ok("path", t.path === "/api/x402/x402-agent-api-gateway-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-api-gateway-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("base 7", res.base_cost_usd === 7);
ok("bot calls 1.1M", res.bot_calls === 1100000);
ok("waste 3.85", res.bot_waste_usd === 3.85);
ok("lock verdict", res.verdict === "lock_private");
ok("plans verdict", t.run({...t.validate({...base, unauth_pct: 20, calls_monthly: 12000000}).value}).verdict === "usage_plans");
ok("healthy verdict", t.run({...t.validate({...base, unauth_pct: 20}).value}).verdict === "gateway_healthy");
ok("invalid rejected", !t.validate({calls_monthly: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
