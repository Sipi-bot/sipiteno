// tests-x402/test-x402-agent-captcha-cost.mjs — offline checks for x402-agent-captcha-cost
import { captchaCostTool } from "../api/_lib/x402tools/x402-agent-captcha-cost.mjs";

const t = captchaCostTool;
const base = {"solves_per_month": 200000, "price_per_1000_usd": 2.99, "retry_pct": 25};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-captcha-cost");
ok("path", t.path === "/api/x402/x402-agent-captcha-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-captcha-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("base 598", res.base_cost_usd === 598);
ok("retry 149.5", res.retry_waste_usd === 149.5);
ok("total 747.5", res.total_monthly_usd === 747.5);
ok("per 1000 3.7375", res.per_1000_effective_usd === 3.7375);
ok("switch verdict", res.verdict === "switch_solver");
ok("fix verdict", t.run({...t.validate({...base, retry_pct: 35, price_per_1000_usd: 0.5}).value}).verdict === "fix_payload");
ok("healthy verdict", t.run({...t.validate({...base, retry_pct: 5, price_per_1000_usd: 1}).value}).verdict === "captcha_healthy");
ok("invalid rejected", !t.validate({solves_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
