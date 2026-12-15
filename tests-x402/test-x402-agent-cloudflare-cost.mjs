// tests-x402/test-x402-agent-cloudflare-cost.mjs — offline checks for x402-agent-cloudflare-cost
import { cloudflareCostTool } from "../api/_lib/x402tools/x402-agent-cloudflare-cost.mjs";

const t = cloudflareCostTool;
const base = {"bandwidth_gb": 500, "bot_pct": 40, "cache_hit_pct": 75, "bandwidth_rate_usd": 0.05};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-cloudflare-cost");
ok("path", t.path === "/api/x402/x402-agent-cloudflare-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-cloudflare-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("bw cost 25", res.bandwidth_cost_usd === 25);
ok("bot gb 200", res.bot_waste_gb === 200);
ok("bot waste 10", res.bot_waste_usd === 10);
ok("miss cost 6.25", res.cache_miss_cost_usd === 6.25);
ok("bot verdict", res.verdict === "bot_wall");
ok("tune verdict", t.run({...t.validate({...base, bot_pct: 10, cache_hit_pct: 30}).value}).verdict === "cache_tune");
ok("healthy verdict", t.run({...t.validate({...base, bot_pct: 10}).value}).verdict === "cdn_healthy");
ok("invalid rejected", !t.validate({bandwidth_gb: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
