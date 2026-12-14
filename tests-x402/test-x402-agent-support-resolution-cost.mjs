// tests-x402/test-x402-agent-support-resolution-cost.mjs — offline checks for x402-agent-support-resolution-cost
import { supportResolutionCostTool } from "../api/_lib/x402tools/x402-agent-support-resolution-cost.mjs";

const t = supportResolutionCostTool;
const base = {"tickets_per_month": 800, "ai_resolution_pct": 40, "ai_cost_per_resolution_usd": 0.99, "human_minutes_per_ticket": 12, "human_rate_usd": 25};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-support-resolution-cost");
ok("path", t.path === "/api/x402/x402-agent-support-resolution-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-support-resolution-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("ai 320", res.ai_tickets === 320);
ok("ai cost 316.8", res.ai_cost_usd === 316.8);
ok("human 2400", res.human_cost_usd === 2400);
ok("total 2716.8", res.total_monthly_usd === 2716.8);
ok("blended 3.4", res.blended_per_ticket_usd === 3.4);
ok("saved 1283.2", res.saved_usd === 1283.2);
ok("raise verdict", res.verdict === "raise_automation");
ok("keep human verdict", t.run({...t.validate({...base, ai_cost_per_resolution_usd: 6}).value}).verdict === "keep_human");
ok("healthy verdict", t.run({...t.validate({...base, ai_resolution_pct: 80}).value}).verdict === "chat_healthy");
ok("invalid rejected", !t.validate({tickets_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
