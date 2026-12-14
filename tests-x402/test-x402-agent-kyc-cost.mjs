// tests-x402/test-x402-agent-kyc-cost.mjs — offline checks for x402-agent-kyc-cost
import { kycCostTool } from "../api/_lib/x402tools/x402-agent-kyc-cost.mjs";

const t = kycCostTool;
const base = {"verifications_per_month": 400, "price_per_verification_usd": 1.25, "pass_rate_pct": 78, "manual_review_pct": 30, "review_minutes": 15, "reviewer_hourly_usd": 30};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-kyc-cost");
ok("path", t.path === "/api/x402/x402-agent-kyc-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-kyc-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("api 500", res.api_cost_usd === 500);
ok("manual hours 30", res.manual_hours === 30);
ok("manual cost 900", res.manual_cost_usd === 900);
ok("verified 312", res.verified_users === 312);
ok("per verified 4.49", res.per_verified_user_usd === 4.49);
ok("failed waste 110", res.failed_waste_usd === 110);
ok("total 1400", res.total_monthly_usd === 1400);
ok("automate verdict", res.verdict === "automate_reviews");
ok("fix funnel verdict", t.run({...t.validate({...base, pass_rate_pct: 45}).value}).verdict === "fix_funnel");
ok("healthy verdict", t.run({...t.validate({...base, manual_review_pct: 10}).value}).verdict === "kyc_healthy");
ok("invalid rejected", !t.validate({verifications_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
