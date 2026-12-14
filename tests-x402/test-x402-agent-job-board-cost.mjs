// tests-x402/test-x402-agent-job-board-cost.mjs — offline checks for x402-agent-job-board-cost
import { jobBoardCostTool } from "../api/_lib/x402tools/x402-agent-job-board-cost.mjs";

const t = jobBoardCostTool;
const base = {"sponsored_posts_per_month": 5, "applicants_per_month": 400, "price_per_post_usd": 120, "qualified_pct": 12};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-job-board-cost");
ok("path", t.path === "/api/x402/x402-agent-job-board-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-job-board-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("posts 600", res.post_cost_usd === 600);
ok("qualified 48", res.qualified_applicants === 48);
ok("per qual 12.5", res.per_qualified_applicant_usd === 12.5);
ok("waste 528", res.unqualified_waste_usd === 528);
ok("copy verdict", res.verdict === "fix_ad_copy");
ok("budget verdict", t.run({...t.validate({...base, applicants_per_month: 5, qualified_pct: 30}).value}).verdict === "budget_posts");
ok("healthy verdict", t.run({...t.validate({...base, qualified_pct: 40}).value}).verdict === "hiring_healthy");
ok("invalid rejected", !t.validate({sponsored_posts_per_month: 0, applicants_per_month: 1}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
