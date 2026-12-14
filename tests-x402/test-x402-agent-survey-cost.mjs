// tests-x402/test-x402-agent-survey-cost.mjs — offline checks for x402-agent-survey-cost
import { surveyCostTool } from "../api/_lib/x402tools/x402-agent-survey-cost.mjs";

const t = surveyCostTool;
const base = {"responses_per_month": 8000, "price_per_response_usd": 0.5, "seats": 3, "seat_cost_usd": 30, "partial_pct": 25};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-survey-cost");
ok("path", t.path === "/api/x402/x402-agent-survey-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-survey-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("resp 4000", res.response_cost_usd === 4000);
ok("partial 1000", res.partial_waste_usd === 1000);
ok("seats 90", res.seat_total_usd === 90);
ok("complete 6000", res.complete_responses === 6000);
ok("total 4090", res.total_monthly_usd === 4090);
ok("per complete 0.68", res.per_complete_response_usd === 0.68);
ok("premium verdict", res.verdict === "drop_premium_tier");
ok("shorten verdict", t.run({...t.validate({...base, partial_pct: 45, price_per_response_usd: 0.01}).value}).verdict === "shorten_survey");
ok("healthy verdict", t.run({...t.validate({...base, responses_per_month: 100, price_per_response_usd: 0.01}).value}).verdict === "survey_healthy");
ok("invalid rejected", !t.validate({responses_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
