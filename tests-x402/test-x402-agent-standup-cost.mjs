// tests-x402/test-x402-agent-standup-cost.mjs — offline checks for x402-agent-standup-cost
import { standupCostTool } from "../api/_lib/x402tools/x402-agent-standup-cost.mjs";

const t = standupCostTool;
const base = {"devs": 15, "standup_minutes": 15, "hourly_rate_usd": 50, "days": 20, "async_minutes": 3, "tool_monthly_usd": 49};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-standup-cost");
ok("path", t.path === "/api/x402/x402-agent-standup-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-standup-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("live 3750", res.live_standup_cost_usd === 3750);
ok("async 799", res.async_total_usd === 799);
ok("saved 2951", res.saved_usd === 2951);
ok("per dev 250", res.per_dev_month_usd === 250);
ok("switch verdict", res.verdict === "switch_async");
ok("keep live verdict", t.run({...t.validate({...base, devs: 3}).value}).verdict === "keep_live");
ok("healthy verdict", t.run({...t.validate({...base, devs: 5, standup_minutes: 2, hourly_rate_usd: 10}).value}).verdict === "standup_healthy");
ok("invalid rejected", !t.validate({devs: 0}).ok);
ok("no NaN", !JSON.stringify(res).includes('NaN'));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));
console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
