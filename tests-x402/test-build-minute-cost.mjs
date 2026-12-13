// tests-x402/test-build-minute-cost.mjs — offline checks for x402-build-minute-cost
import { buildMinuteCost, buildMinuteVerdict, buildMinuteCostTool } from "../api/_lib/x402tools/x402-build-minute-cost.mjs";

const base = {
  builds_per_day: 15,
  avg_build_minutes: 8,
  included_minutes: 6000,
  overage_per_minute_usd: 0.008,
  cache_savings_pct: 30,
  engineer_wait_hourly_usd: 70,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", buildMinuteCostTool.slug === "x402-build-minute-cost");
ok("path", buildMinuteCostTool.path === "/api/x402/x402-build-minute-cost");
ok("priceAtomic", buildMinuteCostTool.priceAtomic === 2000);
ok("priceLabel", buildMinuteCostTool.priceLabel === "0.002");
ok("serviceName", buildMinuteCostTool.serviceName === "Sipiteno Build Minute Cost");
ok("tags", Array.isArray(buildMinuteCostTool.tags) && buildMinuteCostTool.tags.includes("agent-tools") && buildMinuteCostTool.tags.includes("microsaas-analog"));
ok("description length <= 500", buildMinuteCostTool.description.length <= 500);
ok("description has slug", buildMinuteCostTool.description.includes("x402-build-minute-cost"));
ok("required four", buildMinuteCostTool.required.length === 4 && buildMinuteCostTool.required[0] === "builds_per_day");
ok("exampleQuery all strings", Object.values(buildMinuteCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing builds", buildMinuteCostTool.validate({}).error === "BUILDS_PER_DAY_REQUIRED");
ok("blank builds", buildMinuteCostTool.validate({ builds_per_day: " " }).error === "BUILDS_PER_DAY_REQUIRED");
ok("builds zero", buildMinuteCostTool.validate({ ...base, builds_per_day: 0 }).error === "BUILDS_PER_DAY_INVALID (INTEGER >= 1)");
ok("builds negative", buildMinuteCostTool.validate({ ...base, builds_per_day: -3 }).error === "BUILDS_PER_DAY_INVALID (INTEGER >= 1)");
ok("builds non-integer", buildMinuteCostTool.validate({ ...base, builds_per_day: 2.5 }).error === "BUILDS_PER_DAY_INVALID (INTEGER >= 1)");
ok("missing avg", buildMinuteCostTool.validate({ ...base, avg_build_minutes: undefined }).error === "AVG_BUILD_MINUTES_REQUIRED");
ok("avg zero", buildMinuteCostTool.validate({ ...base, avg_build_minutes: 0 }).error === "AVG_BUILD_MINUTES_INVALID (POSITIVE NUMBER)");
ok("avg negative", buildMinuteCostTool.validate({ ...base, avg_build_minutes: -5 }).error === "AVG_BUILD_MINUTES_INVALID (POSITIVE NUMBER)");
ok("missing included", buildMinuteCostTool.validate({ ...base, included_minutes: undefined }).error === "INCLUDED_MINUTES_REQUIRED");
ok("included negative", buildMinuteCostTool.validate({ ...base, included_minutes: -1 }).error === "INCLUDED_MINUTES_INVALID (INTEGER >= 0)");
ok("included non-integer", buildMinuteCostTool.validate({ ...base, included_minutes: 10.5 }).error === "INCLUDED_MINUTES_INVALID (INTEGER >= 0)");
ok("missing overage rate", buildMinuteCostTool.validate({ ...base, overage_per_minute_usd: undefined }).error === "OVERAGE_PER_MINUTE_USD_REQUIRED");
ok("overage rate negative", buildMinuteCostTool.validate({ ...base, overage_per_minute_usd: -0.01 }).error === "OVERAGE_PER_MINUTE_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("cache above 100", buildMinuteCostTool.validate({ ...base, cache_savings_pct: 101 }).error === "CACHE_SAVINGS_PCT_INVALID (NUMBER 0-100)");
ok("cache negative", buildMinuteCostTool.validate({ ...base, cache_savings_pct: -1 }).error === "CACHE_SAVINGS_PCT_INVALID (NUMBER 0-100)");
ok("hourly negative", buildMinuteCostTool.validate({ ...base, engineer_wait_hourly_usd: -20 }).error === "ENGINEER_WAIT_HOURLY_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", buildMinuteCostTool.validate(base).ok === true);
ok("strings coerced", buildMinuteCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.builds_per_day === 15);

// defaults
const defaults = buildMinuteCostTool.validate({ builds_per_day: "5", avg_build_minutes: "10", included_minutes: "0", overage_per_minute_usd: "0" }).value;
ok("default cache 30", defaults.cache_savings_pct === 30);
ok("default hourly 70", defaults.engineer_wait_hourly_usd === 70);

// hand fixture: 15*8*22 = 2640 min/mo, all inside 6000 included -> $0 overage;
// wait = 15*22*(8*0.7/60)*70*0.2 = 431.20 (within_included, idle wait is the real bill)
const r = buildMinuteCost(base);
ok("monthly_minutes 2640", r.monthly_minutes === 2640);
ok("billed_minutes 0", r.billed_minutes === 0);
ok("overage 0", r.overage === 0);
ok("cache_cut 792", r.cache_cut === 792);
ok("overage_after 0", r.overage_after === 0);
ok("wait_cost 431.2", r.wait_cost === 431.2);
ok("total_monthly 431.2", r.total_monthly === 431.2);
ok("fixture verdict within_included", r.verdict === "within_included");
ok("headline mentions 431.20", r.headline.includes("431.20"));
ok("money_note idle wait", r.money_note.includes("idle wait"));

// add_cache branch: 30*12*22=7920, billed 3920 -> $78.40 overage; cache 40% -> $15.04
const cacheWin = buildMinuteCost({ ...base, builds_per_day: 30, avg_build_minutes: 12, included_minutes: 4000, overage_per_minute_usd: 0.02, cache_savings_pct: 40 });
ok("cache win overage 78.4", cacheWin.overage === 78.4);
ok("cache win overage_after 15.04", cacheWin.overage_after === 15.04);
ok("cache win wait 1108.8", cacheWin.wait_cost === 1108.8);
ok("cache win total 1187.2", cacheWin.total_monthly === 1187.2);
ok("verdict add_cache", cacheWin.verdict === "add_cache");
ok("add_cache headline has both dollars", cacheWin.headline.includes("78.40") && cacheWin.headline.includes("15.04"));

// upgrade_plan branch: cache 0, 20*30*22=13200, billed 10200 -> $306 overage
const upgrade = buildMinuteCost({ ...base, builds_per_day: 20, avg_build_minutes: 30, included_minutes: 3000, overage_per_minute_usd: 0.03, cache_savings_pct: 0 });
ok("upgrade overage 306", upgrade.overage === 306);
ok("upgrade overage_after 306 (no cache)", upgrade.overage_after === 306);
ok("upgrade wait 3080", upgrade.wait_cost === 3080);
ok("upgrade total 3386", upgrade.total_monthly === 3386);
ok("verdict upgrade_plan", upgrade.verdict === "upgrade_plan");
ok("upgrade headline has 306.00", upgrade.headline.includes("306.00"));

// gap branch: overage 38, no cache win (cache 0) -> still within_included fallback
const gap = buildMinuteCost({ ...base, builds_per_day: 40, avg_build_minutes: 10, included_minutes: 5000, overage_per_minute_usd: 0.01, cache_savings_pct: 0 });
ok("gap overage 38", gap.overage === 38);
ok("gap verdict within_included", gap.verdict === "within_included");

// max(0) edges
const allIncluded = buildMinuteCost({ ...base, included_minutes: 9999 });
ok("included swallows minutes -> billed 0", allIncluded.billed_minutes === 0 && allIncluded.overage === 0);
const cacheAll = buildMinuteCost({ ...base, cache_savings_pct: 100, included_minutes: 0 });
ok("cache 100 cuts all minutes", cacheAll.cache_cut === 2640 && cacheAll.after_cache_billed === undefined);
ok("cache 100 overage_after 0", cacheAll.overage_after === 0);
ok("cache 100 wait 0", cacheAll.wait_cost === 0);
ok("zero overage rate", buildMinuteCost({ ...base, overage_per_minute_usd: 0 }).overage === 0);

// verdict boundaries
ok("overage 50 not add_cache", buildMinuteVerdict(50, 10) === "within_included");
ok("overage 50.01 add_cache", buildMinuteVerdict(50.01, 10) === "add_cache");
ok("overage 200 not upgrade_plan", buildMinuteVerdict(200, 200) === "within_included");
ok("overage 200.01 no cache win -> upgrade_plan", buildMinuteVerdict(200.01, 200.01) === "upgrade_plan");
ok("cache win beats upgrade_plan", buildMinuteVerdict(300, 299) === "add_cache");
ok("flat 300 -> upgrade_plan", buildMinuteVerdict(300, 300) === "upgrade_plan");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(buildMinuteCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in buildMinuteCostTool.outputExample));
ok("outputExample numbers are numbers", ["monthly_minutes", "billed_minutes", "overage", "cache_cut", "overage_after", "wait_cost", "total_monthly"].every((k) => typeof buildMinuteCostTool.outputExample[k] === "number"));
const exampleRun = await buildMinuteCostTool.run(buildMinuteCostTool.validate(buildMinuteCostTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === buildMinuteCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
