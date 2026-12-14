// tests-x402/test-x402-agent-email-campaign-cost.mjs — offline checks for x402-agent-email-campaign-cost
import { emailCampaignCostTool } from "../api/_lib/x402tools/x402-agent-email-campaign-cost.mjs";

const t = emailCampaignCostTool;
const base = {"sends_per_month": 25000, "per_send_cost_usd": 0.001, "value_per_reply_usd": 120, "platform_monthly_usd": 45, "reply_rate_pct": 1.6};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-email-campaign-cost");
ok("path", t.path === "/api/x402/x402-agent-email-campaign-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-email-campaign-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("total 70", res.total_campaign_cost_usd === 70);
ok("cpr 0.18", res.cost_per_reply_usd === 0.18);
ok("roi 685.71", res.roi_multiple === 685.71);
ok("scale", res.verdict === "scale_campaign");
ok("stop verdict", t.run({...t.validate({...base, value_per_reply_usd: 0.5, reply_rate_pct: 0.01}).value}).verdict === "stop_sending");
ok("invalid rejected", !t.validate({sends_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
