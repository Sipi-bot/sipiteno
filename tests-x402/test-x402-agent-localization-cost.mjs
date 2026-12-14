// tests-x402/test-x402-agent-localization-cost.mjs — offline checks for x402-agent-localization-cost
import { localizationCostTool } from "../api/_lib/x402tools/x402-agent-localization-cost.mjs";

const t = localizationCostTool;
const base = {"word_count": 8200, "languages": 12, "per_word_cost_usd": 0.055, "review_pct": 25, "review_rate_usd": 0.03};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-localization-cost");
ok("path", t.path === "/api/x402/x402-agent-localization-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-localization-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 6150", res.total_cost_usd === 6150);
ok("per lang 512.5", res.per_language_usd === 512.5);
ok("negotiate_tier", res.verdict === "negotiate_tier");
ok("healthy verdict", t.run({...t.validate({...base, languages: 3}).value}).verdict === "localization_healthy");
ok("defaults applied", t.run(t.validate({word_count: 1000, languages: 2}).value).total_cost_usd === 120);
ok("invalid rejected", !t.validate({languages: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
