// tests-x402/test-x402-agent-form-builder-cost.mjs — offline checks for x402-agent-form-builder-cost
import { formBuilderCostTool } from "../api/_lib/x402tools/x402-agent-form-builder-cost.mjs";

const t = formBuilderCostTool;
const base = {"responses_per_month": 5000, "forms": 8, "platform_monthly_usd": 89, "completion_pct": 65, "spam_pct": 5, "value_per_completed_response_usd": 2};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-form-builder-cost");
ok("path", t.path === "/api/x402/x402-agent-form-builder-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-form-builder-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("completed 3250", res.completed_responses === 3250);
ok("wasted 250", res.wasted_responses === 250);
ok("per completed 0.03", res.per_completed_usd === 0.03);
ok("roi 73.03", res.roi_multiple === 73.03);
ok("healthy", res.verdict === "forms_healthy");
ok("cap verdict", t.run({...t.validate({...base, spam_pct: 15}).value}).verdict === "cap_responses");
ok("invalid rejected", !t.validate({responses_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
