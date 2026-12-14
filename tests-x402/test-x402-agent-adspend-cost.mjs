// tests-x402/test-x402-agent-adspend-cost.mjs — offline checks for x402-agent-adspend-cost
import { adspendCostTool } from "../api/_lib/x402tools/x402-agent-adspend-cost.mjs";

const t = adspendCostTool;
const base = {"spend_monthly_usd": 4000, "conversions_per_month": 40, "target_cpa_usd": 50, "waste_pct": 25};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-adspend-cost");
ok("path", t.path === "/api/x402/x402-agent-adspend-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-adspend-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("wasted 1000", res.wasted_usd === 1000);
ok("cpa 100", res.effective_cpa_usd === 100);
ok("pause verdict", res.verdict === "pause_zero_converters");
ok("cut verdict", t.run({...t.validate({...base, waste_pct: 10, spend_monthly_usd: 3600}).value}).verdict === "cut_wasted_keywords");
ok("healthy verdict", t.run({...t.validate({...base, waste_pct: 10, spend_monthly_usd: 2000}).value}).verdict === "ads_healthy");
ok("invalid rejected", !t.validate({conversions_per_month: 0, spend_monthly_usd: 100}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
