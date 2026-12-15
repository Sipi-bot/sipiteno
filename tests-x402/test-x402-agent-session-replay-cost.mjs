// tests-x402/test-x402-agent-session-replay-cost.mjs — offline checks for x402-agent-session-replay-cost
import { sessionReplayCostTool } from "../api/_lib/x402tools/x402-agent-session-replay-cost.mjs";

const t = sessionReplayCostTool;
const base = { sessions_monthly: 200000, capture_pct: 25 };
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-session-replay-cost");
ok("path", t.path === "/api/x402/x402-agent-session-replay-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc has slug", t.description.includes("x402-agent-session-replay-cost") && t.description.length <= 500);
ok("exampleQuery all strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("validate(exQ) ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("captured 50000", res.captured_sessions === 50000);
ok("replay 500", res.replay_cost_usd === 500);
ok("storage 3.15", res.storage_cost_usd === 3.15);
ok("total 503.15", res.total_monthly_usd === 503.15);
ok("unwatched 425", res.unwatched_waste_usd === 425);
ok("sample verdict", res.verdict === "sample_replays");
ok("capture verdict", t.run({ ...t.validate({ ...base, capture_pct: 60, watched_pct: 30, retention_months: 3 }).value }).verdict === "sample_replays");
ok("trim verdict", t.run({ ...t.validate({ ...base, watched_pct: 30, retention_months: 8 }).value }).verdict === "trim_retention");
ok("healthy verdict", t.run({ ...t.validate({ ...base, watched_pct: 30, retention_months: 3 }).value }).verdict === "replay_healthy");
ok("invalid rejected", "!t.validate({ sessions_monthly: 0 }).ok");
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches run", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
