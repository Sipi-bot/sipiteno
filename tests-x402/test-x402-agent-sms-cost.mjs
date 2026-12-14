// tests-x402/test-x402-agent-sms-cost.mjs — offline checks for x402-agent-sms-cost
import { smsCostTool } from "../api/_lib/x402tools/x402-agent-sms-cost.mjs";

const t = smsCostTool;
const base = {"messages_per_month": 12000, "segments_avg": 1.6, "price_per_segment_usd": 0.0079, "platform_monthly_usd": 20, "delivery_fail_pct": 8};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-sms-cost");
ok("path", t.path === "/api/x402/x402-agent-sms-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-sms-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("message cost 151.68", res.message_cost_usd === 151.68);
ok("wasted 12.13", res.wasted_usd === 12.13);
ok("total 171.68", res.total_monthly_usd === 171.68);
ok("per message 0.01", res.per_message_usd === 0.01);
ok("trim verdict", res.verdict === "trim_segments");
ok("switch verdict", t.run({...t.validate({...base, messages_per_month: 60000}).value}).verdict === "switch_sender");
ok("healthy verdict", t.run({...t.validate({...base, segments_avg: 1}).value}).verdict === "sms_healthy");
ok("invalid rejected", !t.validate({messages_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
