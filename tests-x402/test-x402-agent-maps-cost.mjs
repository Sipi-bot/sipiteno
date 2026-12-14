// tests-x402/test-x402-agent-maps-cost.mjs — offline checks for x402-agent-maps-cost
import { mapsCostTool } from "../api/_lib/x402tools/x402-agent-maps-cost.mjs";

const t = mapsCostTool;
const base = {"calls_per_month": 50000, "price_per_call_usd": 0.005, "premium_pct": 0, "premium_multiplier": 5, "duplicate_pct": 30};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-maps-cost");
ok("path", t.path === "/api/x402/x402-agent-maps-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-maps-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("base 250", res.base_cost_usd === 250);
ok("wasted 75", res.wasted_usd === 75);
ok("total 325", res.total_monthly_usd === 325);
ok("cache verdict", res.verdict === "cache_geocode");
ok("drop premium verdict", t.run({...t.validate({...base, premium_pct: 50}).value}).verdict === "drop_premium");
ok("premium cost", t.run({...t.validate({...base, premium_pct: 50}).value}).premium_cost_usd === 625);
ok("invalid rejected", !t.validate({calls_per_month: 'x'}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
