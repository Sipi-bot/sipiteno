// tests-x402/test-x402-agent-proxy-cost.mjs — offline checks for x402-agent-proxy-cost
import { proxyCostTool } from "../api/_lib/x402tools/x402-agent-proxy-cost.mjs";

const t = proxyCostTool;
const base = {"gb_per_month": 200, "price_per_gb_usd": 4.5, "cache_hit_pct": 30, "banned_pct": 15};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-proxy-cost");
ok("path", t.path === "/api/x402/x402-agent-proxy-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-proxy-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 900", res.total_monthly_usd === 900);
ok("cache 270", res.cache_savings_usd === 270);
ok("banned 135", res.banned_waste_usd === 135);
ok("effective 630", res.effective_monthly_usd === 630);
ok("per gb 3.15", res.effective_per_gb_usd === 3.15);
ok("cache verdict", res.verdict === "enable_cache");
ok("rotate verdict", t.run({...t.validate({...base, banned_pct: 25, cache_hit_pct: 10}).value}).verdict === "rotate_targets");
ok("healthy verdict", t.run({...t.validate({...base, cache_hit_pct: 10, banned_pct: 5}).value}).verdict === "proxy_healthy");
ok("invalid rejected", !t.validate({gb_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
