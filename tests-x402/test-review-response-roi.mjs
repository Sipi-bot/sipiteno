// tests-x402/test-review-response-roi.mjs — offline checks for x402-review-response-roi
import { reviewResponseRoi, reviewVerdict, reviewResponseRoiTool } from "../api/_lib/x402tools/x402-review-response-roi.mjs";

const base = {
  reviews_per_month: 40,
  pct_negative: 20,
  unanswered_negative_pct: 50,
  avg_response_minutes: 15,
  hourly_wage_usd: 24,
  conversion_lift_from_responses_pct: 2,
  monthly_visitors: 12000,
  avg_order_value_usd: 45,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", reviewResponseRoiTool.slug === "x402-review-response-roi");
ok("path", reviewResponseRoiTool.path === "/api/x402/x402-review-response-roi");
ok("method GET", reviewResponseRoiTool.method === "GET");
ok("priceAtomic", reviewResponseRoiTool.priceAtomic === 2000);
ok("priceLabel", reviewResponseRoiTool.priceLabel === "0.002");
ok("description length <= 500", reviewResponseRoiTool.description.length <= 500);
ok("description has slug", reviewResponseRoiTool.description.includes("x402-review-response-roi"));
ok("description mentions verdicts", ["respond_all", "negative_only", "not_worth_it"].every((v) => reviewResponseRoiTool.description.includes(v)));
ok("required four", reviewResponseRoiTool.required.length === 4 && ["reviews_per_month", "hourly_wage_usd", "monthly_visitors", "avg_order_value_usd"].every((k) => reviewResponseRoiTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(reviewResponseRoiTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery 6 params", Object.keys(reviewResponseRoiTool.exampleQuery).length === 6);

// validate errors
ok("missing reviews", reviewResponseRoiTool.validate({}).error === "REVIEWS_PER_MONTH_REQUIRED");
ok("blank reviews", reviewResponseRoiTool.validate({ reviews_per_month: " " }).error === "REVIEWS_PER_MONTH_REQUIRED");
ok("reviews zero", reviewResponseRoiTool.validate({ ...base, reviews_per_month: 0 }).error === "REVIEWS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("reviews negative", reviewResponseRoiTool.validate({ ...base, reviews_per_month: -3 }).error === "REVIEWS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("reviews non-integer", reviewResponseRoiTool.validate({ ...base, reviews_per_month: 2.5 }).error === "REVIEWS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing wage", reviewResponseRoiTool.validate({ reviews_per_month: 40 }).error === "HOURLY_WAGE_USD_REQUIRED");
ok("wage zero", reviewResponseRoiTool.validate({ ...base, hourly_wage_usd: 0 }).error === "HOURLY_WAGE_USD_INVALID (POSITIVE NUMBER)");
ok("wage negative", reviewResponseRoiTool.validate({ ...base, hourly_wage_usd: -24 }).error === "HOURLY_WAGE_USD_INVALID (POSITIVE NUMBER)");
ok("missing visitors", reviewResponseRoiTool.validate({ reviews_per_month: 40, hourly_wage_usd: 24 }).error === "MONTHLY_VISITORS_REQUIRED");
ok("visitors non-integer", reviewResponseRoiTool.validate({ ...base, monthly_visitors: 100.5 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors zero", reviewResponseRoiTool.validate({ ...base, monthly_visitors: 0 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("missing aov", reviewResponseRoiTool.validate({ reviews_per_month: 40, hourly_wage_usd: 24, monthly_visitors: 12000 }).error === "AVG_ORDER_VALUE_USD_REQUIRED");
ok("aov zero", reviewResponseRoiTool.validate({ ...base, avg_order_value_usd: 0 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("pct_negative over 100", reviewResponseRoiTool.validate({ ...base, pct_negative: 120 }).error === "PCT_NEGATIVE_INVALID (NUMBER 0..100)");
ok("pct_negative negative", reviewResponseRoiTool.validate({ ...base, pct_negative: -1 }).error === "PCT_NEGATIVE_INVALID (NUMBER 0..100)");
ok("unanswered over 100", reviewResponseRoiTool.validate({ ...base, unanswered_negative_pct: 101 }).error === "UNANSWERED_NEGATIVE_PCT_INVALID (NUMBER 0..100)");
ok("minutes zero", reviewResponseRoiTool.validate({ ...base, avg_response_minutes: 0 }).error === "AVG_RESPONSE_MINUTES_INVALID (POSITIVE NUMBER)");
ok("minutes negative", reviewResponseRoiTool.validate({ ...base, avg_response_minutes: -5 }).error === "AVG_RESPONSE_MINUTES_INVALID (POSITIVE NUMBER)");
ok("lift over 100", reviewResponseRoiTool.validate({ ...base, conversion_lift_from_responses_pct: 150 }).error === "CONVERSION_LIFT_FROM_RESPONSES_PCT_INVALID (NUMBER 0..100)");
ok("lift negative", reviewResponseRoiTool.validate({ ...base, conversion_lift_from_responses_pct: -2 }).error === "CONVERSION_LIFT_FROM_RESPONSES_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", reviewResponseRoiTool.validate(base).ok === true);
ok("strings coerced", reviewResponseRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.reviews_per_month === 40);

// defaults
const defaults = reviewResponseRoiTool.validate({ reviews_per_month: "30", hourly_wage_usd: "20", monthly_visitors: "8000", avg_order_value_usd: "40" }).value;
ok("default pct_negative 20", defaults.pct_negative === 20);
ok("default unanswered 50", defaults.unanswered_negative_pct === 50);
ok("default minutes 12", defaults.avg_response_minutes === 12);
ok("default lift 2", defaults.conversion_lift_from_responses_pct === 2);

// hand fixture: 40 reviews, 20% neg -> 8 neg, 50% unanswered -> 4; minutes 600/60;
// labor 240/24; lift revenue full 12000*2%*45 = 10800, per response 270;
// weights 48 / 8 -> incremental 12960 / 2160; nets 12720 / 2136; verdict respond_all
const r = reviewResponseRoi(base);
ok("negative_reviews 8", r.negative_reviews === 8);
ok("unanswered_negatives 4", r.unanswered_negatives === 4);
ok("response_minutes_all 600", r.response_minutes_all === 600);
ok("response_minutes_negative 60", r.response_minutes_negative === 60);
ok("labor_cost_all 240", r.labor_cost_all_usd === 240);
ok("labor_cost_negative_only 24", r.labor_cost_negative_only_usd === 24);
ok("incremental_revenue_all 12960", r.incremental_revenue_all_usd === 12960);
ok("incremental_revenue_negative_only 2160", r.incremental_revenue_negative_only_usd === 2160);
ok("net_gain_all 12720", r.net_gain_all_usd === 12720);
ok("net_gain_negative_only 2136", r.net_gain_negative_only_usd === 2136);
ok("revenue_per_labor_dollar 54", r.revenue_per_labor_dollar === 54);
ok("fixture verdict respond_all", r.verdict === "respond_all");
ok("headline mentions 240.00", r.headline.includes("240.00"));
ok("headline mentions 12960.00", r.headline.includes("12960.00"));
ok("headline mentions verdict", r.headline.startsWith("respond_all"));
ok("money_note covers labor", r.money_note.includes("covers the labor"));
ok("action non-trivial", typeof r.action === "string" && r.action.length > 40);

// negative_only branch: expensive labor, net_all -2425, net_neg +50 -> negative_only
// 100 reviews, 10% neg -> 10, 100% unanswered; min 15, wage 240 -> labor 6000/600;
// vis 13000, lift 1, aov 25 -> per-response 32.5, weights 110/20 -> 3575/650
const negOnly = reviewResponseRoi({ reviews_per_month: 100, pct_negative: 10, unanswered_negative_pct: 100, avg_response_minutes: 15, hourly_wage_usd: 240, conversion_lift_from_responses_pct: 1, monthly_visitors: 13000, avg_order_value_usd: 25 });
ok("negOnly net_all -2425", negOnly.net_gain_all_usd === -2425);
ok("negOnly net_neg 50", negOnly.net_gain_negative_only_usd === 50);
ok("negOnly verdict", negOnly.verdict === "negative_only");
ok("negOnly money_note labor expensive", negOnly.money_note.includes("labor is expensive"));
ok("negOnly headline negative_only", negOnly.headline.startsWith("negative_only"));

// not_worth_it branch: tiny traffic, tiny aov -> both nets negative
// 40 reviews, vis 10, lift 1, aov 5, wage 15 -> incremental 0.6/0.1, labor 150/15
const notWorth = reviewResponseRoi({ ...base, hourly_wage_usd: 15, conversion_lift_from_responses_pct: 1, monthly_visitors: 10, avg_order_value_usd: 5 });
ok("notWorth net_all -149.4", notWorth.net_gain_all_usd === -149.4);
ok("notWorth net_neg -14.9", notWorth.net_gain_negative_only_usd === -14.9);
ok("notWorth verdict", notWorth.verdict === "not_worth_it");
ok("notWorth money_note cannot cover", notWorth.money_note.includes("cannot cover"));
ok("notWorth headline verdict", notWorth.headline.startsWith("not_worth_it"));

// verdict helper boundaries
ok("boundary all>0 and neg<all -> respond_all", reviewVerdict(100, 50) === "respond_all");
ok("boundary tie positive -> respond_all", reviewVerdict(50, 50) === "respond_all");
ok("boundary neg>all and neg>0 -> negative_only", reviewVerdict(100, 150) === "negative_only");
ok("boundary neg>all but neg<=0 -> not_worth_it", reviewVerdict(-100, -50) === "not_worth_it");
ok("boundary all<=0 neg<all -> not_worth_it", reviewVerdict(-10, -200) === "not_worth_it");
ok("boundary both zero -> not_worth_it", reviewVerdict(0, 0) === "not_worth_it");

// zero lift guard: no measurable revenue -> not_worth_it even with cheap labor
const zeroLift = reviewResponseRoi({ ...base, hourly_wage_usd: 1, conversion_lift_from_responses_pct: 0 });
ok("zero lift incremental 0", zeroLift.incremental_revenue_all_usd === 0);
ok("zero lift net_all negative", zeroLift.net_gain_all_usd < 0);
ok("zero lift verdict", zeroLift.verdict === "not_worth_it");

// pct_negative 0: no negatives, negative-only plan is free and empty
const noNeg = reviewResponseRoi({ ...base, pct_negative: 0 });
ok("no neg -> negative_reviews 0", noNeg.negative_reviews === 0);
ok("no neg -> unanswered 0", noNeg.unanswered_negatives === 0);
ok("no neg -> minutes_neg 0", noNeg.response_minutes_negative === 0);
ok("no neg -> labor_neg 0", noNeg.labor_cost_negative_only_usd === 0);
ok("no neg -> net_neg 0", noNeg.net_gain_negative_only_usd === 0);
ok("no neg -> respond_all", noNeg.verdict === "respond_all");

// everything answered already: unanswered 0 collapses the negative-only plan
const allAnswered = reviewResponseRoi({ ...base, unanswered_negative_pct: 0 });
ok("all answered -> unanswered 0", allAnswered.unanswered_negatives === 0);
ok("all answered -> net_neg 0", allAnswered.net_gain_negative_only_usd === 0);
ok("all answered -> respond_all", allAnswered.verdict === "respond_all");

// rounding: 37 reviews, 33% neg -> 12.21, 45% unanswered -> 5.4945; minutes 629/93.41;
// wage 19.5 -> labor 204.43/30.36; vis 3456, lift 1.7, aov 28.5 -> per-response 45.2549...
// weights 49.21/10.989 -> incremental 2226.99/497.31; nets 2022.56/466.95; mult 10.89
const rounding = reviewResponseRoi({ reviews_per_month: 37, pct_negative: 33, unanswered_negative_pct: 45, avg_response_minutes: 17, hourly_wage_usd: 19.5, conversion_lift_from_responses_pct: 1.7, monthly_visitors: 3456, avg_order_value_usd: 28.5 });
ok("rounding negative_reviews r4", rounding.negative_reviews === 12.21);
ok("rounding unanswered r4", rounding.unanswered_negatives === 5.4945);
ok("rounding minutes_all r2", rounding.response_minutes_all === 629);
ok("rounding minutes_neg r2", rounding.response_minutes_negative === 93.41);
ok("rounding labor_all r2", rounding.labor_cost_all_usd === 204.43);
ok("rounding labor_neg r2", rounding.labor_cost_negative_only_usd === 30.36);
ok("rounding incremental_all r2", rounding.incremental_revenue_all_usd === 2226.99);
ok("rounding incremental_neg r2", rounding.incremental_revenue_negative_only_usd === 497.31);
ok("rounding net_all r2", rounding.net_gain_all_usd === 2022.56);
ok("rounding net_neg r2", rounding.net_gain_negative_only_usd === 466.95);
ok("rounding multiplier r2", rounding.revenue_per_labor_dollar === 10.89);

// monotonicity: more traffic -> more incremental revenue, all else equal
const small = reviewResponseRoi({ ...base, monthly_visitors: 1000 });
ok("visitors up -> revenue up", reviewResponseRoi({ ...base, monthly_visitors: 5000 }).incremental_revenue_all_usd > small.incremental_revenue_all_usd);
// higher wage -> higher labor cost, verdict can flip toward negative_only
const cheapWage = reviewResponseRoi({ reviews_per_month: 100, pct_negative: 10, unanswered_negative_pct: 100, avg_response_minutes: 15, hourly_wage_usd: 24, conversion_lift_from_responses_pct: 1, monthly_visitors: 13000, avg_order_value_usd: 25 });
ok("cheap wage -> respond_all", cheapWage.verdict === "respond_all");
ok("expensive wage flips verdict", negOnly.verdict === "negative_only");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(reviewResponseRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in reviewResponseRoiTool.outputExample));
ok("outputExample numbers are numbers", ["negative_reviews", "unanswered_negatives", "response_minutes_all", "response_minutes_negative", "labor_cost_all_usd", "labor_cost_negative_only_usd", "incremental_revenue_all_usd", "incremental_revenue_negative_only_usd", "net_gain_all_usd", "net_gain_negative_only_usd", "revenue_per_labor_dollar"].every((k) => typeof reviewResponseRoiTool.outputExample[k] === "number"));
const exampleRun = await reviewResponseRoiTool.run(reviewResponseRoiTool.validate(reviewResponseRoiTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "action").every((k) => exampleRun[k] === reviewResponseRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("run is deterministic", JSON.stringify(await reviewResponseRoiTool.run(reviewResponseRoiTool.validate(reviewResponseRoiTool.exampleQuery).value)) === JSON.stringify(exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
