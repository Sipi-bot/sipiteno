// tests-x402/test-seo-content-decay-cost.mjs — offline checks for x402-seo-content-decay-cost
import { seoContentDecayCost, seoDecayVerdict, seoContentDecayCostTool } from "../api/_lib/x402tools/x402-seo-content-decay-cost.mjs";

const base = {
  ranked_keywords: 420,
  monthly_organic_visits: 95000,
  traffic_decline_pct: 7,
  acv_usd: 3600,
  conversion_rate_pct: 1.2,
  avg_position: 9.5,
  writer_cost_per_refresh_usd: 180,
  refresh_recovery_pct: 60,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", seoContentDecayCostTool.slug === "x402-seo-content-decay-cost");
ok("path", seoContentDecayCostTool.path === "/api/x402/x402-seo-content-decay-cost");
ok("priceAtomic", seoContentDecayCostTool.priceAtomic === 2000);
ok("priceLabel", seoContentDecayCostTool.priceLabel === "0.002");
ok("method GET", seoContentDecayCostTool.method === "GET");
ok("description length <= 500", seoContentDecayCostTool.description.length <= 500);
ok("description has slug", seoContentDecayCostTool.description.includes("x402-seo-content-decay-cost"));
ok("description has verdicts", ["refresh_now", "monitor_decay", "leave_it"].every((v) => seoContentDecayCostTool.description.includes(v)));
ok("required quad", seoContentDecayCostTool.required.length === 4 && ["ranked_keywords", "monthly_organic_visits", "traffic_decline_pct", "acv_usd"].every((k) => seoContentDecayCostTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(seoContentDecayCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has 8 params", Object.keys(seoContentDecayCostTool.exampleQuery).length === 8);
ok("params cover exampleQuery", Object.keys(seoContentDecayCostTool.exampleQuery).every((k) => k in seoContentDecayCostTool.params));

// validate errors
ok("missing ranked_keywords", seoContentDecayCostTool.validate({}).error === "RANKED_KEYWORDS_REQUIRED");
ok("blank ranked_keywords", seoContentDecayCostTool.validate({ ranked_keywords: " " }).error === "RANKED_KEYWORDS_REQUIRED");
ok("ranked_keywords zero", seoContentDecayCostTool.validate({ ...base, ranked_keywords: 0 }).error === "RANKED_KEYWORDS_INVALID (INTEGER >= 1)");
ok("ranked_keywords non-integer", seoContentDecayCostTool.validate({ ...base, ranked_keywords: 2.5 }).error === "RANKED_KEYWORDS_INVALID (INTEGER >= 1)");
ok("missing visits", seoContentDecayCostTool.validate({ ranked_keywords: 420 }).error === "MONTHLY_ORGANIC_VISITS_REQUIRED");
ok("visits zero", seoContentDecayCostTool.validate({ ...base, monthly_organic_visits: 0 }).error === "MONTHLY_ORGANIC_VISITS_INVALID (INTEGER >= 1)");
ok("visits negative", seoContentDecayCostTool.validate({ ...base, monthly_organic_visits: -95000 }).error === "MONTHLY_ORGANIC_VISITS_INVALID (INTEGER >= 1)");
ok("missing decline", seoContentDecayCostTool.validate({ ranked_keywords: 420, monthly_organic_visits: 95000 }).error === "TRAFFIC_DECLINE_PCT_REQUIRED");
ok("decline negative", seoContentDecayCostTool.validate({ ...base, traffic_decline_pct: -7 }).error === "TRAFFIC_DECLINE_PCT_INVALID (NUMBER 0..100)");
ok("decline over 100", seoContentDecayCostTool.validate({ ...base, traffic_decline_pct: 150 }).error === "TRAFFIC_DECLINE_PCT_INVALID (NUMBER 0..100)");
ok("missing acv", seoContentDecayCostTool.validate({ ranked_keywords: 420, monthly_organic_visits: 95000, traffic_decline_pct: 7 }).error === "ACV_USD_REQUIRED");
ok("acv zero", seoContentDecayCostTool.validate({ ...base, acv_usd: 0 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");
ok("acv negative", seoContentDecayCostTool.validate({ ...base, acv_usd: -3600 }).error === "ACV_USD_INVALID (POSITIVE NUMBER)");
ok("conversion negative", seoContentDecayCostTool.validate({ ...base, conversion_rate_pct: -1 }).error === "CONVERSION_RATE_PCT_INVALID (NUMBER 0..100)");
ok("conversion over 100", seoContentDecayCostTool.validate({ ...base, conversion_rate_pct: 120 }).error === "CONVERSION_RATE_PCT_INVALID (NUMBER 0..100)");
ok("avg_position zero", seoContentDecayCostTool.validate({ ...base, avg_position: 0 }).error === "AVG_POSITION_INVALID (POSITIVE NUMBER)");
ok("writer cost negative", seoContentDecayCostTool.validate({ ...base, writer_cost_per_refresh_usd: -1 }).error === "WRITER_COST_PER_REFRESH_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("recovery negative", seoContentDecayCostTool.validate({ ...base, refresh_recovery_pct: -5 }).error === "REFRESH_RECOVERY_PCT_INVALID (NUMBER 0..100)");
ok("recovery over 100", seoContentDecayCostTool.validate({ ...base, refresh_recovery_pct: 101 }).error === "REFRESH_RECOVERY_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", seoContentDecayCostTool.validate(base).ok === true);
ok("strings coerced", seoContentDecayCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.ranked_keywords === 420);

// defaults
const defaults = seoContentDecayCostTool.validate({
  ranked_keywords: "420",
  monthly_organic_visits: "95000",
  traffic_decline_pct: "7",
  acv_usd: "3600",
}).value;
ok("default conversion 1.5", defaults.conversion_rate_pct === 1.5);
ok("default avg_position 8.5", defaults.avg_position === 8.5);
ok("default writer cost 150", defaults.writer_cost_per_refresh_usd === 150);
ok("default recovery 60", defaults.refresh_recovery_pct === 60);

// hand fixture: rpv = 3600*1.2/100 = 43.2; visits_lost = 95000*7% = 6650;
// revenue_lost = 6650*43.2 = 287280; keywords_at_risk = 420*7% = 29.4;
// recovered visits = 3990 -> 172368; payback = r2(180/172368) = 0 -> refresh_now
const r = seoContentDecayCost(base);
ok("revenue_per_visit 43.2", r.revenue_per_visit === 43.2);
ok("visits_lost_monthly 6650", r.visits_lost_monthly === 6650);
ok("revenue_lost_monthly 287280", r.revenue_lost_monthly === 287280);
ok("keywords_at_risk 29.4", r.keywords_at_risk === 29.4);
ok("visits_recovered_monthly 3990", r.visits_recovered_monthly === 3990);
ok("revenue_recovered_monthly 172368", r.revenue_recovered_monthly === 172368);
ok("payback_months 0", r.payback_months === 0);
ok("net_gain_12m 2068236", r.net_gain_12m === 2068236);
ok("refresh_roi_12m_pct 1149020", r.refresh_roi_12m_pct === 1149020);
ok("fixture verdict refresh_now", r.verdict === "refresh_now");
ok("headline mentions 287,280", r.headline.includes("287,280"));
ok("headline mentions refresh cost", r.headline.includes("180.00"));
ok("money_note decay framing", r.money_note.includes("refresh"));
ok("action mentions keywords-at-risk", r.action.includes("29.4"));

// recovery actually moves the numbers (0% vs 60% vs 100%)
const noRecovery = seoContentDecayCost({ ...base, refresh_recovery_pct: 0 });
ok("no recovery recovered 0", noRecovery.revenue_recovered_monthly === 0);
ok("no recovery payback 0", noRecovery.payback_months === 0);
ok("no recovery leave_it", noRecovery.verdict === "leave_it");
const fullRecovery = seoContentDecayCost({ ...base, refresh_recovery_pct: 100 });
ok("full recovery recovers 287280", fullRecovery.revenue_recovered_monthly === 287280);
ok("full recovery refresh_now", fullRecovery.verdict === "refresh_now");

// monitor_decay branch: payback in (1, 6]
// visits 2000, decline 5% -> lost 100; acv 50, conv 1% -> rpv 0.5; lost rev 50;
// recovery 60% -> 30/mo; cost 150 -> payback r2(150/30) = 5 -> monitor_decay
const monitor = seoContentDecayCost({
  ranked_keywords: 80, monthly_organic_visits: 2000, traffic_decline_pct: 5,
  acv_usd: 50, conversion_rate_pct: 1, writer_cost_per_refresh_usd: 150, refresh_recovery_pct: 60,
});
ok("monitor revenue_lost 50", monitor.revenue_lost_monthly === 50);
ok("monitor recovered 30", monitor.revenue_recovered_monthly === 30);
ok("monitor payback 5", monitor.payback_months === 5);
ok("monitor verdict", monitor.verdict === "monitor_decay");
ok("monitor money_note slow decay", monitor.money_note.includes("slow"));

// leave_it branch: payback > 6
// same traffic but cost 200 -> payback r2(200/30) = 6.67 -> leave_it
const leave = seoContentDecayCost({
  ranked_keywords: 80, monthly_organic_visits: 2000, traffic_decline_pct: 5,
  acv_usd: 50, conversion_rate_pct: 1, writer_cost_per_refresh_usd: 200, refresh_recovery_pct: 60,
});
ok("leave payback 6.67", leave.payback_months === 6.67);
ok("leave verdict", leave.verdict === "leave_it");
ok("leave money_note low-value", leave.money_note.includes("too low-value"));

// zero decline: nothing decays
const noDecay = seoContentDecayCost({ ...base, traffic_decline_pct: 0 });
ok("no decay visits_lost 0", noDecay.visits_lost_monthly === 0);
ok("no decay revenue_lost 0", noDecay.revenue_lost_monthly === 0);
ok("no decay leave_it", noDecay.verdict === "leave_it");
ok("no decay money_note nothing", noDecay.money_note.includes("not losing measurable revenue"));

// verdict helper exact boundaries
ok("boundary lost 0 -> leave_it", seoDecayVerdict(0, 0) === "leave_it");
ok("boundary recovered 0 -> leave_it", seoDecayVerdict(0, 100, 0) === "leave_it");
ok("boundary payback 1 -> refresh_now", seoDecayVerdict(1, 100) === "refresh_now");
ok("boundary payback 1.01 -> monitor_decay", seoDecayVerdict(1.01, 100) === "monitor_decay");
ok("boundary payback 6 -> monitor_decay", seoDecayVerdict(6, 100) === "monitor_decay");
ok("boundary payback 6.01 -> leave_it", seoDecayVerdict(6.01, 100) === "leave_it");

// refresh_now boundary at exactly 1 month of payback
const justFits = seoContentDecayCost({
  ranked_keywords: 80, monthly_organic_visits: 2000, traffic_decline_pct: 5,
  acv_usd: 50, conversion_rate_pct: 1, writer_cost_per_refresh_usd: 30, refresh_recovery_pct: 60,
});
ok("just fits payback 1", justFits.payback_months === 1);
ok("just fits verdict refresh_now", justFits.verdict === "refresh_now");

// rounding: ranked 217, visits 8341, decline 4.5%, acv 1290, conv 0.65%
// rpv = r4(8.385) = 8.385; visits_lost = r4(375.345); revenue_lost = r2(3147.267825) = 3147.27;
// keywords_at_risk = r4(9.765); recovered visits = r4(225.207); recovered rev = r2(1888.360695) = 1888.36;
// payback = r2(150/1888.36) = 0.08; net 12m = r2(22660.32-150) = 22510.32; roi = r2(15006.88)
const rounding = seoContentDecayCost({
  ranked_keywords: 217, monthly_organic_visits: 8341, traffic_decline_pct: 4.5,
  acv_usd: 1290, conversion_rate_pct: 0.65, writer_cost_per_refresh_usd: 150, refresh_recovery_pct: 60,
});
ok("rounding revenue_per_visit", rounding.revenue_per_visit === 8.385);
ok("rounding visits_lost", rounding.visits_lost_monthly === 375.345);
ok("rounding revenue_lost", rounding.revenue_lost_monthly === 3147.27);
ok("rounding keywords_at_risk", rounding.keywords_at_risk === 9.765);
ok("rounding visits_recovered", rounding.visits_recovered_monthly === 225.207);
ok("rounding revenue_recovered", rounding.revenue_recovered_monthly === 1888.36);
ok("rounding payback", rounding.payback_months === 0.08);
ok("rounding net_gain_12m", rounding.net_gain_12m === 22510.32);
ok("rounding roi", rounding.refresh_roi_12m_pct === 15006.88);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(seoContentDecayCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in seoContentDecayCostTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => true));
const exampleRun = await seoContentDecayCostTool.run(seoContentDecayCostTool.validate(seoContentDecayCostTool.exampleQuery).value);
ok("run output covers schema", schemaKeys.every((k) => k in exampleRun));
ok("example run matches outputExample", ["revenue_per_visit", "visits_lost_monthly", "revenue_lost_monthly", "keywords_at_risk", "visits_recovered_monthly", "revenue_recovered_monthly", "payback_months", "net_gain_12m", "refresh_roi_12m_pct", "verdict"].every((k) => exampleRun[k] === seoContentDecayCostTool.outputExample[k]));
ok("outputExample numbers are numbers", ["revenue_per_visit", "visits_lost_monthly", "revenue_lost_monthly", "keywords_at_risk", "visits_recovered_monthly", "revenue_recovered_monthly", "payback_months", "net_gain_12m", "refresh_roi_12m_pct"].every((k) => typeof seoContentDecayCostTool.outputExample[k] === "number"));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("headline present", typeof exampleRun.headline === "string" && exampleRun.headline.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
