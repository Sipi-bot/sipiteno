// tests-x402/test-x402-agent-bug-bounty-cost.mjs — offline checks for x402-agent-bug-bounty-cost
import { bugBountyCostTool } from "../api/_lib/x402tools/x402-agent-bug-bounty-cost.mjs";

const t = bugBountyCostTool;
const base = {"reports_per_month": 30, "avg_reward_usd": 500, "dup_pct": 45};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-bug-bounty-cost");
ok("path", t.path === "/api/x402/x402-agent-bug-bounty-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-bug-bounty-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("payout 15000", res.payout_usd === 15000);
ok("dup 6750", res.dup_waste_usd === 6750);
ok("valid 17", res.valid_reports === 17);
ok("per valid 882.35", res.per_valid_report_usd === 882.35);
ok("triage verdict", res.verdict === "fix_triage");
ok("tier verdict", t.run({...t.validate({...base, reports_per_month: 10, avg_reward_usd: 1500, dup_pct: 20}).value}).verdict === "tier_payouts");
ok("healthy verdict", t.run({...t.validate({...base, dup_pct: 5}).value}).verdict === "bounty_healthy");
ok("invalid rejected", !t.validate({reports_per_month: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
