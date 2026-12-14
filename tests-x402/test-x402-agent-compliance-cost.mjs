// tests-x402/test-x402-agent-compliance-cost.mjs — offline checks for x402-agent-compliance-cost
import { agentComplianceCostTool } from "../api/_lib/x402tools/x402-agent-compliance-cost.mjs";

const t = agentComplianceCostTool;
const base = {"controls_count": 57, "auditor_fee_usd": 8000, "hourly_rate_usd": 85, "hours_per_control": 2, "automation_pct": 60, "platform_monthly_usd": 1200};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-compliance-cost");
ok("path", t.path === "/api/x402/x402-agent-compliance-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-compliance-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("saved 4614", res.saved_usd === 4614);
ok("manual 17690", res.manual_cost_usd === 17690);
ok("automated 13076", res.automated_cost_usd === 13076);
ok("automate_now", res.verdict === "automate_now");
ok("keep_manual verdict", t.run({...t.validate({...base, controls_count: 10, automation_pct: 30}).value}).verdict === "keep_manual");
ok("invalid rejected", !t.validate({controls_count: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
