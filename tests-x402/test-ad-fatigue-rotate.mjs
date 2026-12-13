// tests-x402/test-ad-fatigue-rotate.mjs — offline checks for x402-ad-fatigue-rotate
import { adFatigueRotate, adFatigueVerdict, adFatigueRotateTool } from "../api/_lib/x402tools/x402-ad-fatigue-rotate.mjs";

const base = {
  daily_spend_usd: 500,
  ctr_start_pct: 1.8,
  ctr_now_pct: 0.9,
  days_running: 60,
  target_ctr_pct: 1.0,
  cpa_baseline_usd: 40,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", adFatigueRotateTool.slug === "x402-ad-fatigue-rotate");
ok("path", adFatigueRotateTool.path === "/api/x402/x402-ad-fatigue-rotate");
ok("priceAtomic", adFatigueRotateTool.priceAtomic === 2000);
ok("priceLabel", adFatigueRotateTool.priceLabel === "0.002");
ok("description length <= 500", adFatigueRotateTool.description.length <= 500);
ok("description has slug", adFatigueRotateTool.description.includes("x402-ad-fatigue-rotate"));
ok("required four", adFatigueRotateTool.required.length === 4 && ["daily_spend_usd", "ctr_start_pct", "ctr_now_pct", "days_running"].every((k) => adFatigueRotateTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(adFatigueRotateTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing spend", adFatigueRotateTool.validate({}).error === "DAILY_SPEND_USD_REQUIRED");
ok("blank spend", adFatigueRotateTool.validate({ daily_spend_usd: " " }).error === "DAILY_SPEND_USD_REQUIRED");
ok("spend zero", adFatigueRotateTool.validate({ ...base, daily_spend_usd: 0 }).error === "DAILY_SPEND_USD_INVALID (POSITIVE NUMBER)");
ok("spend negative", adFatigueRotateTool.validate({ ...base, daily_spend_usd: -500 }).error === "DAILY_SPEND_USD_INVALID (POSITIVE NUMBER)");
ok("missing ctr_start", adFatigueRotateTool.validate({ daily_spend_usd: 500 }).error === "CTR_START_PCT_REQUIRED");
ok("ctr_start zero", adFatigueRotateTool.validate({ ...base, ctr_start_pct: 0 }).error === "CTR_START_PCT_INVALID (POSITIVE NUMBER)");
ok("missing ctr_now", adFatigueRotateTool.validate({ daily_spend_usd: 500, ctr_start_pct: 1.8 }).error === "CTR_NOW_PCT_REQUIRED");
ok("ctr_now zero", adFatigueRotateTool.validate({ ...base, ctr_now_pct: 0 }).error === "CTR_NOW_PCT_INVALID (POSITIVE NUMBER)");
ok("ctr_now >= start guard equal", adFatigueRotateTool.validate({ ...base, ctr_now_pct: 1.8 }).error === "CTR_NOW_PCT_INVALID (MUST BE BELOW CTR_START_PCT - NO FATIGUE TO PRICE)");
ok("ctr_now >= start guard above", adFatigueRotateTool.validate({ ...base, ctr_now_pct: 2.5 }).error === "CTR_NOW_PCT_INVALID (MUST BE BELOW CTR_START_PCT - NO FATIGUE TO PRICE)");
ok("missing days", adFatigueRotateTool.validate({ daily_spend_usd: 500, ctr_start_pct: 1.8, ctr_now_pct: 0.9 }).error === "DAYS_RUNNING_REQUIRED");
ok("days zero", adFatigueRotateTool.validate({ ...base, days_running: 0 }).error === "DAYS_RUNNING_INVALID (INTEGER >= 1)");
ok("days non-integer", adFatigueRotateTool.validate({ ...base, days_running: 60.5 }).error === "DAYS_RUNNING_INVALID (INTEGER >= 1)");
ok("target negative", adFatigueRotateTool.validate({ ...base, target_ctr_pct: -1 }).error === "TARGET_CTR_PCT_INVALID (POSITIVE NUMBER)");
ok("cpa zero", adFatigueRotateTool.validate({ ...base, cpa_baseline_usd: 0 }).error === "CPA_BASELINE_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", adFatigueRotateTool.validate(base).ok === true);
ok("strings coerced", adFatigueRotateTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.daily_spend_usd === 500);

// defaults
const defaults = adFatigueRotateTool.validate({ daily_spend_usd: "100", ctr_start_pct: "2", ctr_now_pct: "1.5", days_running: "30" }).value;
ok("default target 1.0", defaults.target_ctr_pct === 1.0);
ok("default cpa 40", defaults.cpa_baseline_usd === 40);

// hand fixture: fatigue r2((1.8-0.9)/1.8*100)=50; ratio 1.8/0.9-1=1 (uncapped);
// cpa_inflation 40*1=40; wasted 500*1*30=15000 -> rotate_now (15000 > 3*800)
const r = adFatigueRotate(base);
ok("fatigue_pct 50", r.fatigue_pct === 50);
ok("ctr_lost_ratio 0.5", r.ctr_lost_ratio === 0.5);
ok("inflation_ratio 1", r.inflation_ratio === 1);
ok("cpa_inflation 40", r.cpa_inflation_usd === 40);
ok("wasted_30d 15000", r.wasted_30d_usd === 15000);
ok("new creative cost 800", r.new_creative_cost_usd === 800);
ok("days echoed 60", r.days_running === 60);
ok("fixture verdict rotate_now", r.verdict === "rotate_now");
ok("headline mentions 15000", r.headline.includes("15000"));
ok("money_note rotate burn", r.money_note.includes("every day of delay"));

// rounding: start 1.3, now 1.07 -> ratio r4(0.23/1.3)=0.1769, fatigue 17.69;
// inflation 1.3/1.07-1=0.21495... (uncapped); cpa r2(40*0.21495)=8.6; wasted r2(500*0.21495*30)=3224.3
const rounding = adFatigueRotate({ daily_spend_usd: 500, ctr_start_pct: 1.3, ctr_now_pct: 1.07, days_running: 14 });
ok("rounding ctr_lost_ratio r4", rounding.ctr_lost_ratio === 0.1769);
ok("rounding fatigue_pct", rounding.fatigue_pct === 17.69);
ok("rounding cpa_inflation r2", rounding.cpa_inflation_usd === 8.6);
ok("rounding wasted r2", rounding.wasted_30d_usd === 3224.3);

// still_fresh branch: mild decay, verdict < 20
const fresh = adFatigueRotate({ daily_spend_usd: 200, ctr_start_pct: 1.5, ctr_now_pct: 1.35, days_running: 10 });
ok("fresh fatigue under 20", fresh.fatigue_pct < 20);
ok("fresh verdict", fresh.verdict === "still_fresh");
ok("fresh money_note", fresh.money_note.includes("not burned out"));

// refresh_soon branch: 20-35 band
const soon = adFatigueRotate({ daily_spend_usd: 300, ctr_start_pct: 2.0, ctr_now_pct: 1.55, days_running: 45 });
ok("soon fatigue in band", soon.fatigue_pct >= 20 && soon.fatigue_pct <= 35);
ok("soon verdict", soon.verdict === "refresh_soon");
ok("soon money_note", soon.money_note.includes("schedule the rotation"));

// refresh_soon even above 35 when waste fails the 3x test
const lowWaste = adFatigueRotate({ daily_spend_usd: 5, ctr_start_pct: 2.0, ctr_now_pct: 1.0, days_running: 90 });
ok("low waste fatigue 50", lowWaste.fatigue_pct === 50);
ok("low waste wasted 150", lowWaste.wasted_30d_usd === 150);
ok("low waste verdict refresh_soon", lowWaste.verdict === "refresh_soon");

// inflation cap: start 2.0, now 0.1 -> raw ratio 19 capped at 3
const capped = adFatigueRotate({ daily_spend_usd: 500, ctr_start_pct: 2.0, ctr_now_pct: 0.1, days_running: 120 });
ok("cap inflation_ratio 3", capped.inflation_ratio === 3);
ok("cap cpa_inflation 120", capped.cpa_inflation_usd === 120);
ok("cap wasted 45000", capped.wasted_30d_usd === 45000);
ok("cap verdict rotate_now", capped.verdict === "rotate_now");

// verdict boundaries via helper
ok("boundary 19.99 still_fresh", adFatigueVerdict(19.99, 100000) === "still_fresh");
ok("boundary 20 refresh_soon", adFatigueVerdict(20, 100000) === "refresh_soon");
ok("boundary 35 refresh_soon", adFatigueVerdict(35, 100000) === "refresh_soon");
ok("boundary 35.01 with waste rotate_now", adFatigueVerdict(35.01, 100000) === "rotate_now");
ok("fatigue 35.01 waste exactly 3x refresh_soon", adFatigueVerdict(35.01, 2400, 800) === "refresh_soon");
ok("fatigue 35.01 waste just over 3x rotate_now", adFatigueVerdict(35.01, 2400.01, 800) === "rotate_now");
ok("high fatigue tiny waste refresh_soon", adFatigueVerdict(90, 100) === "refresh_soon");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(adFatigueRotateTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in adFatigueRotateTool.outputExample));
ok("outputExample numbers are numbers", ["fatigue_pct", "ctr_lost_ratio", "inflation_ratio", "cpa_inflation_usd", "wasted_30d_usd", "new_creative_cost_usd", "days_running"].every((k) => typeof adFatigueRotateTool.outputExample[k] === "number"));
const exampleRun = await adFatigueRotateTool.run(adFatigueRotateTool.validate(adFatigueRotateTool.exampleQuery).value);
ok("example run matches outputExample", ["fatigue_pct", "ctr_lost_ratio", "inflation_ratio", "cpa_inflation_usd", "wasted_30d_usd", "new_creative_cost_usd", "days_running", "verdict"].every((k) => exampleRun[k] === adFatigueRotateTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
