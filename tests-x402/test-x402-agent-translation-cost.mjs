// tests-x402/test-x402-agent-translation-cost.mjs — offline checks for x402-agent-translation-cost
import { translationCostTool } from "../api/_lib/x402tools/x402-agent-translation-cost.mjs";

const t = translationCostTool;
const base = {"chars_per_month": 2000000, "price_per_million_chars_usd": 25, "repeat_pct": 45};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-translation-cost");
ok("path", t.path === "/api/x402/x402-agent-translation-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-translation-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 50", res.total_monthly_usd === 50);
ok("cached 22.5", res.cached_savings_usd === 22.5);
ok("per million 25", res.per_million_effective_usd === 25);
ok("cache verdict", res.verdict === "cache_repeated");
ok("split verdict", t.run({...t.validate({...base, chars_per_month: 60000000, repeat_pct: 10}).value}).verdict === "split_providers");
ok("healthy verdict", t.run({...t.validate({...base, repeat_pct: 10}).value}).verdict === "translation_healthy");
ok("invalid rejected", !t.validate({chars_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
