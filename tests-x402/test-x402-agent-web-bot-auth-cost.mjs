// tests-x402/test-x402-agent-web-bot-auth-cost.mjs — offline checks
import { webBotAuthTool } from "../api/_lib/x402tools/x402-agent-web-bot-auth-cost.mjs";

const t = webBotAuthTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-web-bot-auth-cost");
ok("path", t.path === "/api/x402/x402-agent-web-bot-auth-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-agent-web-bot-auth-cost") && t.description.length <= 500);
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("score 4", res.readiness_score === 4);
ok("missed 19", res.missed_calls_monthly === 19);
ok("missed 0.038", res.missed_revenue_usd === 0.038);
ok("wba verdict", res.verdict === "add_web_bot_auth");
ok("machine verdict", t.run({ ...t.validate({ agent_calls_monthly: 1000, has_manifest: 0 }).value }).verdict === "add_machine_signs");
ok("ready verdict", t.run({ ...t.validate({ agent_calls_monthly: 1000, has_web_bot_auth: 1 }).value }).verdict === "identity_ready");
ok("invalid", "!t.validate({ agent_calls_monthly: 0 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
