// tests-x402/test-agent-autonomy-fit.mjs — offline checks
import { agentAutonomyFitTool } from "../api/_lib/x402tools/x402-agent-autonomy-fit.mjs";

const t = agentAutonomyFitTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-agent-autonomy-fit");
ok("path", t.path === "/api/x402/x402-agent-autonomy-fit");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-agent-autonomy-fit") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("reviewed 1200", res.reviewed_tasks_month === 1200);
ok("auto 2800", res.auto_tasks_month === 2800);
ok("labor 1800", res.review_labor_month_usd === 1800);
ok("errors 56", res.undetected_errors_month === 56);
ok("error loss 3920", res.error_loss_month_usd === 3920);
ok("lower_autonomy verdict", res.verdict === "lower_autonomy");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("auto_error_rate_pct"));
// raise_autonomy: review labor dominates (cheap errors)
ok("raise_autonomy verdict", t.run({ tasks_month: 4000, autonomy_rate_pct: 70, review_minutes_per_task: 3, ops_usd_hour: 30, auto_error_rate_pct: 0.1, error_cost_usd: 40 }).verdict === "raise_autonomy");
// tuned: within 2x both ways (labor 1800, error loss 1000 -> neither 1800>2000 nor 1000>3600)
ok("tuned verdict", t.run({ tasks_month: 4000, autonomy_rate_pct: 70, review_minutes_per_task: 3, ops_usd_hour: 30, auto_error_rate_pct: 1, error_cost_usd: 40 }).verdict === "tuned");
// boundary: labor exactly 2x loss unreachable at integer errors -> use 22 errors (880) vs 23 (920): rate 0.79 -> raise, 0.82 -> tuned
ok("boundary labor just over 2x is raise_autonomy", t.run({ tasks_month: 4000, autonomy_rate_pct: 70, review_minutes_per_task: 3, ops_usd_hour: 30, auto_error_rate_pct: 0.79, error_cost_usd: 40 }).verdict === "raise_autonomy");
ok("boundary labor just under 2x is tuned", t.run({ tasks_month: 4000, autonomy_rate_pct: 70, review_minutes_per_task: 3, ops_usd_hour: 30, auto_error_rate_pct: 0.82, error_cost_usd: 40 }).verdict === "tuned");
// boundary: loss exactly 2x labor -> 90 errors x 40 = 3600 -> not strict > -> tuned (rate 3.21)
ok("boundary loss exactly 2x labor is tuned", t.run({ tasks_month: 4000, autonomy_rate_pct: 70, review_minutes_per_task: 3, ops_usd_hour: 30, auto_error_rate_pct: 3.21, error_cost_usd: 40 }).verdict === "tuned");
// just over: 91 errors -> 3640 > 3600 -> lower_autonomy (rate 3.25)
ok("boundary loss just over 2x is lower_autonomy", t.run({ tasks_month: 4000, autonomy_rate_pct: 70, review_minutes_per_task: 3, ops_usd_hour: 30, auto_error_rate_pct: 3.25, error_cost_usd: 40 }).verdict === "lower_autonomy");
// zero tasks: no division blowup
const zero = t.run({ tasks_month: 0, autonomy_rate_pct: 0, review_minutes_per_task: 0, ops_usd_hour: 0, auto_error_rate_pct: 0, error_cost_usd: 0 });
ok("zero tasks tuned", zero.verdict === "tuned" && zero.review_labor_month_usd === 0 && zero.error_loss_month_usd === 0);
ok("100% autonomy zero labor", t.run({ tasks_month: 100, autonomy_rate_pct: 100, review_minutes_per_task: 5, ops_usd_hour: 30, auto_error_rate_pct: 0, error_cost_usd: 0 }).review_labor_month_usd === 0);
ok("bad rate 101 rejected", t.validate({ tasks_month: 1, autonomy_rate_pct: 101, review_minutes_per_task: 1, ops_usd_hour: 1, auto_error_rate_pct: 1, error_cost_usd: 1 }).ok === false);
ok("fractional tasks rejected", t.validate({ tasks_month: 1.5, autonomy_rate_pct: 0, review_minutes_per_task: 1, ops_usd_hour: 1, auto_error_rate_pct: 1, error_cost_usd: 1 }).ok === false);
ok("negative error cost rejected", t.validate({ tasks_month: 1, autonomy_rate_pct: 0, review_minutes_per_task: 1, ops_usd_hour: 1, auto_error_rate_pct: 1, error_cost_usd: -1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
