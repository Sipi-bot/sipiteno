// tests-x402/test-x402-agent-call-minutes-cost.mjs — offline checks for x402-agent-call-minutes-cost
import { callMinutesCostTool } from "../api/_lib/x402tools/x402-agent-call-minutes-cost.mjs";

const t = callMinutesCostTool;
const base = {"minutes_per_month": 5000, "per_minute_usd": 0.15, "platform_monthly_usd": 99, "calls_resolved": 800, "value_per_resolved_call_usd": 25};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-call-minutes-cost");
ok("path", t.path === "/api/x402/x402-agent-call-minutes-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-call-minutes-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("call 750", res.call_cost_usd === 750);
ok("total 849", res.total_monthly_usd === 849);
ok("per resolved 1.06", res.per_resolved_call_usd === 1.06);
ok("roi 23.56", res.roi_multiple === 23.56);
ok("optimize_prompts", res.verdict === "optimize_prompts");
ok("negotiate verdict", t.run({...t.validate({...base, minutes_per_month: 20000}).value}).verdict === "negotiate_minutes");
ok("invalid rejected", !t.validate({minutes_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
