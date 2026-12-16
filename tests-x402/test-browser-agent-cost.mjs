// tests-x402/test-browser-agent-cost.mjs — offline checks
import { browserAgentCostTool } from "../api/_lib/x402tools/x402-browser-agent-cost.mjs";

const t = browserAgentCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-browser-agent-cost");
ok("path", t.path === "/api/x402/x402-browser-agent-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-browser-agent-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("sessions month 6000", res.sessions_month === 6000);
ok("failed sessions 720", res.failed_sessions_month === 720);
ok("retry minutes 2880", res.retry_minutes_month === 2880);
ok("total minutes 26880", res.total_minutes_month === 26880);
ok("infra 107.52", res.infra_month_usd === 107.52);
ok("retry infra 11.52", res.retry_infra_month_usd === 11.52);
ok("human 1800", res.human_month_usd === 1800);
ok("total 1907.52", res.total_month_usd === 1907.52);
ok("reduce_takeover verdict", res.verdict === "reduce_takeover");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("takeover_minutes_per_fail"));
// cut_fail: share = r/(100+r); r=43 -> retry infra 57.6? recompute: sessions 6000, fail 43% -> failed 2580, retry 10320, total 34320, infra 137.28, retry infra 41.28 > 0.3*137.28=41.18 -> cut_fail
ok("cut_fail verdict", t.run({ sessions_day: 200, minutes_per_session: 4, infra_usd_minute: 0.004, fail_rate_pct: 43, takeover_minutes_per_fail: 0.01, ops_usd_hour: 25 }).verdict === "cut_fail");
// r=42 -> share 29.6% -> not cut; human: failed 2520*0.01/60*25=10.5 < infra 136.8 -> scale_sessions
ok("42% fail with tiny takeover is scale_sessions", t.run({ sessions_day: 200, minutes_per_session: 4, infra_usd_minute: 0.004, fail_rate_pct: 42, takeover_minutes_per_fail: 0.01, ops_usd_hour: 25 }).verdict === "scale_sessions");
// boundary: human exactly equals infra -> not > -> scale_sessions (3000 failed x 10.1/60 x 30 = 15150 = infra 15150)
ok("boundary human exactly infra is scale_sessions", t.run({ sessions_day: 10000, minutes_per_session: 10, infra_usd_minute: 0.005, fail_rate_pct: 1, takeover_minutes_per_fail: 10.1, ops_usd_hour: 30 }).verdict === "scale_sessions");
// just over: takeover 10.11 -> human 15250.25? 3000*10.11/60*30 = 15165 > 15150 -> reduce_takeover
ok("boundary human just over infra is reduce_takeover", t.run({ sessions_day: 10000, minutes_per_session: 10, infra_usd_minute: 0.005, fail_rate_pct: 1, takeover_minutes_per_fail: 10.11, ops_usd_hour: 30 }).verdict === "reduce_takeover");
// cut_fail wins over reduce_takeover (checked first): 60% fail -> share 37.5%, human huge
ok("cut_fail checked before reduce_takeover", t.run({ sessions_day: 200, minutes_per_session: 4, infra_usd_minute: 0.004, fail_rate_pct: 60, takeover_minutes_per_fail: 30, ops_usd_hour: 50 }).verdict === "cut_fail");
// zero volume: no division blowup, scale path
const zero = t.run({ sessions_day: 0, minutes_per_session: 0, infra_usd_minute: 0, fail_rate_pct: 0, takeover_minutes_per_fail: 0, ops_usd_hour: 0 });
ok("zero volume scale_sessions", zero.verdict === "scale_sessions" && zero.total_month_usd === 0 && zero.failed_sessions_month === 0);
ok("fractional minutes accepted", t.run({ sessions_day: 100, minutes_per_session: 2.5, infra_usd_minute: 0, fail_rate_pct: 0, takeover_minutes_per_fail: 0, ops_usd_hour: 0 }).total_minutes_month === 7500);
ok("bad fail 101 rejected", t.validate({ sessions_day: 1, minutes_per_session: 4, infra_usd_minute: 0.001, fail_rate_pct: 101, takeover_minutes_per_fail: 1, ops_usd_hour: 1 }).ok === false);
ok("fractional sessions rejected", t.validate({ sessions_day: 1.5, minutes_per_session: 4, infra_usd_minute: 0.001, fail_rate_pct: 0, takeover_minutes_per_fail: 1, ops_usd_hour: 1 }).ok === false);
ok("negative infra rejected", t.validate({ sessions_day: 1, minutes_per_session: 4, infra_usd_minute: -1, fail_rate_pct: 0, takeover_minutes_per_fail: 1, ops_usd_hour: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
