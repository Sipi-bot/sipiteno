// tests-x402/test-x402-agent-analytics-cost.mjs — offline checks for x402-agent-analytics-cost
import { analyticsCostTool } from "../api/_lib/x402tools/x402-agent-analytics-cost.mjs";

const t = analyticsCostTool;
const base = { mtus: 120000, events_monthly: 30000000 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-analytics-cost");
ok("path", t.path === "/api/x402/x402-agent-analytics-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-analytics-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("mtu 6000", res.mtu_cost_usd === 6000);
ok("events 300", res.event_cost_usd === 300);
ok("total 6300", res.total_monthly_usd === 6300);
ok("bot waste 630", res.bot_waste_usd === 630);
ok("sample verdict", res.verdict === "sample_events");
ok("mtu verdict", t.run({ ...t.validate({ ...base, events_monthly: 10000000, bot_pct: 40 }).value }).verdict === "reset_mtu_tiers");
ok("healthy verdict", t.run({ ...t.validate({ ...base, events_monthly: 10000000, bot_pct: 10 }).value }).verdict === "analytics_healthy");
ok("invalid rejected", "!t.validate({ mtus: 0, events_monthly: 1 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
