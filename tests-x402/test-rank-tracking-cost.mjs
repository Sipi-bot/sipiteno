// tests-x402/test-rank-tracking-cost.mjs — offline checks for x402-rank-tracking-cost
import { rankTrackingCost, rankTrackingCostTool } from "../api/_lib/x402tools/x402-rank-tracking-cost.mjs";

const base = {
  keywords_tracked: 750,
  plan_cost_usd: 199,
  manual_checks_per_month: 40,
  minutes_per_check: 6,
  hourly_rate_usd: 35,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", rankTrackingCostTool.slug === "x402-rank-tracking-cost");
ok("path", rankTrackingCostTool.path === "/api/x402/x402-rank-tracking-cost");
ok("method", rankTrackingCostTool.method === "GET");
ok("priceAtomic", rankTrackingCostTool.priceAtomic === 2000);
ok("priceLabel", rankTrackingCostTool.priceLabel === "0.002");
ok("serviceName set", typeof rankTrackingCostTool.serviceName === "string" && rankTrackingCostTool.serviceName.length > 3);
ok("tags array", Array.isArray(rankTrackingCostTool.tags) && rankTrackingCostTool.tags.includes("agent-tools") && rankTrackingCostTool.tags.includes("seo") && rankTrackingCostTool.tags.includes("cost"));
ok("description length <= 500", rankTrackingCostTool.description.length <= 500);
ok("description has slug", rankTrackingCostTool.description.includes("x402-rank-tracking-cost"));
ok("description has verdicts", rankTrackingCostTool.description.includes("keep_tool") && rankTrackingCostTool.description.includes("downgrade_plan") && rankTrackingCostTool.description.includes("manual_ok"));
ok("description has price", rankTrackingCostTool.description.includes("$0.002 on Base."));
ok("required five", rankTrackingCostTool.required.length === 5 && rankTrackingCostTool.required.includes("keywords_tracked") && rankTrackingCostTool.required.includes("plan_cost_usd") && rankTrackingCostTool.required.includes("manual_checks_per_month") && rankTrackingCostTool.required.includes("minutes_per_check") && rankTrackingCostTool.required.includes("hourly_rate_usd"));
ok("exampleQuery all strings", Object.values(rankTrackingCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", rankTrackingCostTool.required.every((k) => k in rankTrackingCostTool.exampleQuery));
ok("outputSchema types all fields", ["manual_labor_usd", "checks_needed_weekly_usd", "total_tool_monthly_usd", "labor_at_stake_usd", "saving_pct", "verdict", "money_note", "headline", "action"].every((k) => rankTrackingCostTool.outputSchema.properties[k]?.type));

// validate errors
ok("missing keywords", rankTrackingCostTool.validate({}).error === "KEYWORDS_TRACKED_REQUIRED");
ok("blank keywords", rankTrackingCostTool.validate({ keywords_tracked: " " }).error === "KEYWORDS_TRACKED_REQUIRED");
ok("keywords below floor", rankTrackingCostTool.validate({ ...base, keywords_tracked: 9 }).error === "KEYWORDS_TRACKED_INVALID (INTEGER >= 10)");
ok("keywords non-integer", rankTrackingCostTool.validate({ ...base, keywords_tracked: 10.5 }).error === "KEYWORDS_TRACKED_INVALID (INTEGER >= 10)");
ok("keywords negative", rankTrackingCostTool.validate({ ...base, keywords_tracked: -5 }).error === "KEYWORDS_TRACKED_INVALID (INTEGER >= 10)");
ok("missing plan", rankTrackingCostTool.validate({ keywords_tracked: 750 }).error === "PLAN_COST_USD_REQUIRED");
ok("plan negative", rankTrackingCostTool.validate({ ...base, plan_cost_usd: -1 }).error === "PLAN_COST_USD_INVALID (NUMBER >= 0)");
ok("plan NaN", rankTrackingCostTool.validate({ ...base, plan_cost_usd: "abc" }).error === "PLAN_COST_USD_INVALID (NUMBER >= 0)");
ok("missing checks", rankTrackingCostTool.validate({ keywords_tracked: 750, plan_cost_usd: 199 }).error === "MANUAL_CHECKS_PER_MONTH_REQUIRED");
ok("checks zero", rankTrackingCostTool.validate({ ...base, manual_checks_per_month: 0 }).error === "MANUAL_CHECKS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("checks non-integer", rankTrackingCostTool.validate({ ...base, manual_checks_per_month: 2.5 }).error === "MANUAL_CHECKS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing minutes", rankTrackingCostTool.validate({ keywords_tracked: 750, plan_cost_usd: 199, manual_checks_per_month: 40 }).error === "MINUTES_PER_CHECK_REQUIRED");
ok("minutes zero", rankTrackingCostTool.validate({ ...base, minutes_per_check: 0 }).error === "MINUTES_PER_CHECK_INVALID (POSITIVE NUMBER)");
ok("minutes negative", rankTrackingCostTool.validate({ ...base, minutes_per_check: -3 }).error === "MINUTES_PER_CHECK_INVALID (POSITIVE NUMBER)");
ok("missing rate", rankTrackingCostTool.validate({ keywords_tracked: 750, plan_cost_usd: 199, manual_checks_per_month: 40, minutes_per_check: 6 }).error === "HOURLY_RATE_USD_REQUIRED");
ok("rate zero", rankTrackingCostTool.validate({ ...base, hourly_rate_usd: 0 }).error === "HOURLY_RATE_USD_INVALID (POSITIVE NUMBER)");
ok("rate negative", rankTrackingCostTool.validate({ ...base, hourly_rate_usd: -35 }).error === "HOURLY_RATE_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", rankTrackingCostTool.validate(base).ok === true);
ok("strings coerced", rankTrackingCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.keywords_tracked === 750);

// hand fixture (exampleQuery): manual labor 40*6/60*35 = 140.00;
// weekly coverage 750/7*4.33*6/60*35 = 1623.75 exactly; plan 199 > labor 140
// -> saving_pct 0 -> verdict downgrade_plan
const r = rankTrackingCost(base);
ok("manual_labor_usd 140", r.manual_labor_usd === 140);
ok("checks_needed_weekly_usd 1623.75", r.checks_needed_weekly_usd === 1623.75);
ok("total_tool_monthly_usd 199", r.total_tool_monthly_usd === 199);
ok("labor_at_stake_usd equals weekly", r.labor_at_stake_usd === r.checks_needed_weekly_usd);
ok("saving_pct 0 when plan>labor", r.saving_pct === 0);
ok("fixture verdict downgrade_plan", r.verdict === "downgrade_plan");
ok("headline mentions 199.00", r.headline.includes("199.00"));
ok("headline mentions 140.00", r.headline.includes("140.00"));
ok("headline names verdict", r.headline.startsWith("downgrade_plan:"));
ok("money_note premium", r.money_note.includes("premium"));

// manual labor math exact: 37 checks * 7.5 min / 60 * 22.5 rate = 104.0625 -> 104.06
const labor = rankTrackingCost({ keywords_tracked: 100, plan_cost_usd: 10, manual_checks_per_month: 37, minutes_per_check: 7.5, hourly_rate_usd: 22.5 });
ok("labor exact 104.06", labor.manual_labor_usd === 104.06);
ok("labor echo plan", labor.total_tool_monthly_usd === 10);
// weekly coverage exact: 70/7*4.33*5/60*30 = 108.25
const weekly = rankTrackingCost({ keywords_tracked: 70, plan_cost_usd: 10, manual_checks_per_month: 10, minutes_per_check: 5, hourly_rate_usd: 30 });
ok("weekly exact 108.25", weekly.checks_needed_weekly_usd === 108.25);

// verdict boundaries
// keep_tool: saving >= 60 -> plan 100 vs labor 250 -> 60.00 exactly
const keep = rankTrackingCost({ keywords_tracked: 750, plan_cost_usd: 100, manual_checks_per_month: 100, minutes_per_check: 15, hourly_rate_usd: 10 });
ok("keep saving 60", keep.saving_pct === 60);
ok("keep verdict keep_tool", keep.verdict === "keep_tool");
// just under 60 -> plan 100.50 vs labor 250 -> 59.80 -> manual_ok (plan < labor)
const justUnder = rankTrackingCost({ keywords_tracked: 750, plan_cost_usd: 100.5, manual_checks_per_month: 100, minutes_per_check: 15, hourly_rate_usd: 10 });
ok("just under saving 59.8", justUnder.saving_pct === 59.8);
ok("just under verdict manual_ok", justUnder.verdict === "manual_ok");
// plan == labor -> saving 0, not plan>labor -> manual_ok
const tie = rankTrackingCost({ keywords_tracked: 750, plan_cost_usd: 140, manual_checks_per_month: 40, minutes_per_check: 6, hourly_rate_usd: 35 });
ok("tie saving 0", tie.saving_pct === 0);
ok("tie verdict manual_ok", tie.verdict === "manual_ok");
// plan slightly above labor -> downgrade_plan
const slightlyOver = rankTrackingCost({ keywords_tracked: 750, plan_cost_usd: 140.01, manual_checks_per_month: 40, minutes_per_check: 6, hourly_rate_usd: 35 });
ok("slightly over verdict downgrade_plan", slightlyOver.verdict === "downgrade_plan");
// free plan, labor > 0 -> saving 100 -> keep_tool
const free = rankTrackingCost({ keywords_tracked: 750, plan_cost_usd: 0, manual_checks_per_month: 40, minutes_per_check: 6, hourly_rate_usd: 35 });
ok("free plan saving 100", free.saving_pct === 100);
ok("free plan verdict keep_tool", free.verdict === "keep_tool");

// saving_pct edge: plan > labor => 0 (not negative)
const overpriced = rankTrackingCost({ keywords_tracked: 100, plan_cost_usd: 999, manual_checks_per_month: 5, minutes_per_check: 5, hourly_rate_usd: 20 });
ok("overpriced saving 0", overpriced.saving_pct === 0);
ok("overpriced verdict downgrade_plan", overpriced.verdict === "downgrade_plan");

// determinism + purity: same input twice, byte-identical JSON, all numbers finite
const runA = await rankTrackingCostTool.run(rankTrackingCostTool.validate(base).value);
const runB = await rankTrackingCostTool.run(rankTrackingCostTool.validate(base).value);
ok("deterministic run", JSON.stringify(runA) === JSON.stringify(runB));
ok("all numeric fields finite", ["manual_labor_usd", "checks_needed_weekly_usd", "total_tool_monthly_usd", "labor_at_stake_usd", "saving_pct"].every((k) => Number.isFinite(runA[k])));
ok("money fields have <= 2 decimals", [runA.manual_labor_usd, runA.checks_needed_weekly_usd, runA.total_tool_monthly_usd, runA.saving_pct].every((x) => Math.round(x * 100) === x * 100));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(rankTrackingCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in rankTrackingCostTool.outputExample));
ok("outputExample no extra keys", Object.keys(rankTrackingCostTool.outputExample).every((k) => k in rankTrackingCostTool.outputSchema.properties));
ok("schema required all present in outputExample", rankTrackingCostTool.outputSchema.required.every((k) => k in rankTrackingCostTool.outputExample));
ok("outputExample numbers are numbers", schemaKeys.filter((k) => k !== "verdict" && k !== "money_note" && k !== "headline" && k !== "action").every((k) => typeof rankTrackingCostTool.outputExample[k] === "number"));
const exampleRun = await rankTrackingCostTool.run(rankTrackingCostTool.validate(rankTrackingCostTool.exampleQuery).value);
ok("example run matches outputExample exactly", JSON.stringify(exampleRun) === JSON.stringify(rankTrackingCostTool.outputExample));
ok("example run verdict downgrade_plan", exampleRun.verdict === "downgrade_plan");
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
