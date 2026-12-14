// tests-x402/test-x402-agent-seo-tools-cost.mjs — offline checks for x402-agent-seo-tools-cost
import { seoToolsCostTool } from "../api/_lib/x402tools/x402-agent-seo-tools-cost.mjs";

const t = seoToolsCostTool;
const base = {"subscriptions_monthly_usd": 400, "tracked_keywords": 2000, "reports_used_pct": 25};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-seo-tools-cost");
ok("path", t.path === "/api/x402/x402-agent-seo-tools-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-seo-tools-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("wasted 300", res.wasted_usd === 300);
ok("per keyword 0.2", res.per_keyword_usd === 0.2);
ok("trim verdict", res.verdict === "trim_subscriptions");
ok("consolidate verdict", t.run({...t.validate({...base, tracked_keywords: 400, reports_used_pct: 80}).value}).verdict === "consolidate_projects");
ok("healthy verdict", t.run({...t.validate({...base, reports_used_pct: 80}).value}).verdict === "seo_healthy");
ok("invalid rejected", !t.validate({tracked_keywords: 0, subscriptions_monthly_usd: 10}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
