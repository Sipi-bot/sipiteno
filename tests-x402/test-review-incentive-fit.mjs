// tests-x402/test-review-incentive-fit.mjs — offline checks for x402-review-incentive-fit
import { reviewIncentiveFit, reviewVerdict, reviewIncentiveFitTool } from "../api/_lib/x402tools/x402-review-incentive-fit.mjs";

const base = {
  orders_per_month: 400,
  review_rate_pct_pct_optional_use_pct: 10,
  incentive_cost_usd: 5,
  review_lift_pct: 30,
  conversion_lift_per_review_pct: 0.02,
  monthly_visitors: 8000,
  avg_order_value_usd: 60,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", reviewIncentiveFitTool.slug === "x402-review-incentive-fit");
ok("path", reviewIncentiveFitTool.path === "/api/x402/x402-review-incentive-fit");
ok("method", reviewIncentiveFitTool.method === "GET");
ok("priceAtomic", reviewIncentiveFitTool.priceAtomic === 2000);
ok("priceLabel", reviewIncentiveFitTool.priceLabel === "0.002");
ok("serviceName", typeof reviewIncentiveFitTool.serviceName === "string" && reviewIncentiveFitTool.serviceName.length > 3);
ok("description length <= 500", reviewIncentiveFitTool.description.length <= 500);
ok("description has slug", reviewIncentiveFitTool.description.includes("x402-review-incentive-fit"));
ok("description has verdicts", ["pay_for_reviews", "cheaper_nudges", "skip_incentives"].every((v) => reviewIncentiveFitTool.description.includes(v)));
ok("required four", reviewIncentiveFitTool.required.length === 4 && ["orders_per_month", "incentive_cost_usd", "monthly_visitors", "avg_order_value_usd"].every((k) => reviewIncentiveFitTool.required.includes(k)));
ok("params cover all inputs", ["orders_per_month", "review_rate_pct_pct_optional_use_pct", "incentive_cost_usd", "review_lift_pct", "conversion_lift_per_review_pct", "monthly_visitors", "avg_order_value_usd"].every((k) => k in reviewIncentiveFitTool.params));
ok("exampleQuery all strings", Object.values(reviewIncentiveFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers every param", Object.keys(reviewIncentiveFitTool.params).every((k) => k in reviewIncentiveFitTool.exampleQuery));

// validate errors
ok("missing orders", reviewIncentiveFitTool.validate({}).error === "ORDERS_PER_MONTH_REQUIRED");
ok("blank orders", reviewIncentiveFitTool.validate({ orders_per_month: " " }).error === "ORDERS_PER_MONTH_REQUIRED");
ok("orders zero", reviewIncentiveFitTool.validate({ ...base, orders_per_month: 0 }).error === "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("orders negative", reviewIncentiveFitTool.validate({ ...base, orders_per_month: -400 }).error === "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("orders non-integer", reviewIncentiveFitTool.validate({ ...base, orders_per_month: 400.5 }).error === "ORDERS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing incentive cost", reviewIncentiveFitTool.validate({ orders_per_month: 400 }).error === "INCENTIVE_COST_USD_REQUIRED");
ok("incentive cost zero", reviewIncentiveFitTool.validate({ ...base, incentive_cost_usd: 0 }).error === "INCENTIVE_COST_USD_INVALID (POSITIVE NUMBER)");
ok("incentive cost negative", reviewIncentiveFitTool.validate({ ...base, incentive_cost_usd: -5 }).error === "INCENTIVE_COST_USD_INVALID (POSITIVE NUMBER)");
ok("missing visitors", reviewIncentiveFitTool.validate({ orders_per_month: 400, incentive_cost_usd: 5 }).error === "MONTHLY_VISITORS_REQUIRED");
ok("visitors zero", reviewIncentiveFitTool.validate({ ...base, monthly_visitors: 0 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors non-integer", reviewIncentiveFitTool.validate({ ...base, monthly_visitors: 80.8 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("missing aov", reviewIncentiveFitTool.validate({ orders_per_month: 400, incentive_cost_usd: 5, monthly_visitors: 8000 }).error === "AVG_ORDER_VALUE_USD_REQUIRED");
ok("aov zero", reviewIncentiveFitTool.validate({ ...base, avg_order_value_usd: 0 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("aov negative", reviewIncentiveFitTool.validate({ ...base, avg_order_value_usd: -60 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("review rate over 100", reviewIncentiveFitTool.validate({ ...base, review_rate_pct_pct_optional_use_pct: 101 }).error === "REVIEW_RATE_PCT_PCT_OPTIONAL_USE_PCT_INVALID (NUMBER 0..100)");
ok("review rate negative", reviewIncentiveFitTool.validate({ ...base, review_rate_pct_pct_optional_use_pct: -1 }).error === "REVIEW_RATE_PCT_PCT_OPTIONAL_USE_PCT_INVALID (NUMBER 0..100)");
ok("review lift over 100", reviewIncentiveFitTool.validate({ ...base, review_lift_pct: 150 }).error === "REVIEW_LIFT_PCT_INVALID (NUMBER 0..100)");
ok("review lift negative", reviewIncentiveFitTool.validate({ ...base, review_lift_pct: -30 }).error === "REVIEW_LIFT_PCT_INVALID (NUMBER 0..100)");
ok("conv lift negative", reviewIncentiveFitTool.validate({ ...base, conversion_lift_per_review_pct: -0.02 }).error === "CONVERSION_LIFT_PER_REVIEW_PCT_INVALID (NUMBER 0..100)");
ok("conv lift over 100", reviewIncentiveFitTool.validate({ ...base, conversion_lift_per_review_pct: 120 }).error === "CONVERSION_LIFT_PER_REVIEW_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", reviewIncentiveFitTool.validate(base).ok === true);
ok("strings coerced", reviewIncentiveFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.incentive_cost_usd === 5);

// defaults
const defaults = reviewIncentiveFitTool.validate({ orders_per_month: "400", incentive_cost_usd: "5", monthly_visitors: "8000", avg_order_value_usd: "60" }).value;
ok("default review rate 10", defaults.review_rate_pct_pct_optional_use_pct === 10);
ok("default review lift 30", defaults.review_lift_pct === 30);
ok("default conv lift 0.02", defaults.conversion_lift_per_review_pct === 0.02);

// hand fixture: 400 orders at 10% = 40 organic reviews; +30% lift = 12 extra;
// 12 * 5 USD = 60 incentive; lift on visitors 0.02pp * 12 = 0.24pp ->
// 8000 * 0.24% = 19.2 extra orders * 60 USD = 1152 revenue; net 1092; roi 19.2x
const r = reviewIncentiveFit(base);
ok("organic_reviews 40", r.organic_reviews === 40);
ok("extra_reviews 12", r.extra_reviews === 12);
ok("incentive_cost 60", r.incentive_cost === 60);
ok("conv lift total 0.24", r.conversion_lift_total_pct === 0.24);
ok("extra_orders 19.2", r.extra_orders === 19.2);
ok("revenue_gain 1152", r.revenue_gain === 1152);
ok("net_monthly_gain 1092", r.net_monthly_gain === 1092);
ok("roi_multiple 19.2", r.roi_multiple === 19.2);
ok("fixture verdict pay_for_reviews", r.verdict === "pay_for_reviews");
ok("headline mentions 60.00", r.headline.includes("60.00"));
ok("headline mentions 1092.00", r.headline.includes("1092.00"));
ok("money_note nets out", r.money_note.includes("nets out positive"));
ok("action mentions budget cap", r.action.includes("cap the monthly budget"));

// zero lift: nothing bought, skip
const noLift = reviewIncentiveFit({ ...base, review_lift_pct: 0 });
ok("no-lift extra_reviews 0", noLift.extra_reviews === 0);
ok("no-lift incentive 0", noLift.incentive_cost === 0);
ok("no-lift roi 0", noLift.roi_multiple === 0);
ok("no-lift skip_incentives", noLift.verdict === "skip_incentives");
ok("no-lift money_note nothing to buy", noLift.money_note.includes("nothing to buy"));
ok("no-lift headline says 0 extra reviews", noLift.headline.includes("0 extra reviews"));

// losing case: lift revenue below payout -> skip_incentives
// visitors 100, 0.24pp -> 0.24 extra orders * 10 USD = 2.40 vs 60 incentive -> net -57.6
const losing = reviewIncentiveFit({ ...base, monthly_visitors: 100, avg_order_value_usd: 10 });
ok("losing extra_orders 0.24", losing.extra_orders === 0.24);
ok("losing revenue 2.4", losing.revenue_gain === 2.4);
ok("losing net -57.6", losing.net_monthly_gain === -57.6);
ok("losing skip_incentives", losing.verdict === "skip_incentives");
ok("losing money_note loses money", losing.money_note.includes("loses money"));

// cheaper_nudges branch: net positive but roi under 3x
// 100 orders, 10% rate, 10% lift -> 10 organic, 1 extra review * 50 USD = 50;
// 0.05pp * 1 on 1000 visitors = 0.5 extra orders * 200 USD = 100 revenue; net 50; roi 2x
const nudges = reviewIncentiveFit({ orders_per_month: 100, review_rate_pct_pct_optional_use_pct: 10, incentive_cost_usd: 50, review_lift_pct: 10, conversion_lift_per_review_pct: 0.05, monthly_visitors: 1000, avg_order_value_usd: 200 });
ok("nudges extra_reviews 1", nudges.extra_reviews === 1);
ok("nudges incentive 50", nudges.incentive_cost === 50);
ok("nudges extra_orders 0.5", nudges.extra_orders === 0.5);
ok("nudges revenue 100", nudges.revenue_gain === 100);
ok("nudges net 50", nudges.net_monthly_gain === 50);
ok("nudges roi 2", nudges.roi_multiple === 2);
ok("nudges verdict", nudges.verdict === "cheaper_nudges");
ok("nudges money_note free", nudges.money_note.includes("free"));
ok("nudges headline under 3x", nudges.headline.includes("under 3x"));

// boundary roi == 3 -> pay_for_reviews; roi 2.7 -> cheaper_nudges
ok("verdict helper roi 3 pays", reviewVerdict(1, 100, 3) === "pay_for_reviews");
ok("verdict helper roi 2.99 nudges", reviewVerdict(1, 1, 2.99) === "cheaper_nudges");
ok("verdict helper net 0 skips", reviewVerdict(1, 0, 5) === "skip_incentives");
ok("verdict helper net negative skips", reviewVerdict(5, -1, 5) === "skip_incentives");
ok("verdict helper 0 reviews skips", reviewVerdict(0, 0, 0) === "skip_incentives");
const roi3 = reviewIncentiveFit({ orders_per_month: 100, review_rate_pct_pct_optional_use_pct: 10, incentive_cost_usd: 50, review_lift_pct: 10, conversion_lift_per_review_pct: 0.015, monthly_visitors: 1000, avg_order_value_usd: 1000 });
ok("roi3 revenue 150", roi3.revenue_gain === 150);
ok("roi3 roi 3 pays", roi3.roi_multiple === 3 && roi3.verdict === "pay_for_reviews");
const roiUnder = reviewIncentiveFit({ orders_per_month: 100, review_rate_pct_pct_optional_use_pct: 10, incentive_cost_usd: 50, review_lift_pct: 10, conversion_lift_per_review_pct: 0.015, monthly_visitors: 1000, avg_order_value_usd: 900 });
ok("roi2.7 net 85", roiUnder.net_monthly_gain === 85);
ok("roi2.7 verdict nudges", roiUnder.roi_multiple === 2.7 && roiUnder.verdict === "cheaper_nudges");

// rounding: 3741 orders * 7.3% -> organic r4(273.093); *12.5% -> extra r4(34.136625)=34.1366;
// *3.33 -> incentive r2(113.674878)=113.67; 0.037*34.1366=1.2630542pp on 22111 visitors
// -> extra r4(279.273914)=279.2739; *17.2 -> revenue r2(4803.51); net 4689.84; roi 42.26x
const rounding = reviewIncentiveFit({ orders_per_month: 3741, review_rate_pct_pct_optional_use_pct: 7.3, incentive_cost_usd: 3.33, review_lift_pct: 12.5, conversion_lift_per_review_pct: 0.037, monthly_visitors: 22111, avg_order_value_usd: 17.2 });
ok("rounding organic r4", rounding.organic_reviews === 273.093);
ok("rounding extra r4", rounding.extra_reviews === 34.1366);
ok("rounding incentive r2", rounding.incentive_cost === 113.67);
ok("rounding conv lift", rounding.conversion_lift_total_pct === 1.2630542);
ok("rounding extra orders r4", rounding.extra_orders === 279.2739);
ok("rounding revenue r2", rounding.revenue_gain === 4803.51);
ok("rounding net r2", rounding.net_monthly_gain === 4689.84);
ok("rounding roi r2", rounding.roi_multiple === 42.26);

// visitors actually drive the lift: doubling visitors doubles extra orders
const doubleVisitors = reviewIncentiveFit({ ...base, monthly_visitors: 16000 });
ok("visitors scale extra orders", doubleVisitors.extra_orders === 38.4);
ok("visitors scale revenue", doubleVisitors.revenue_gain === 2304);

// determinism: same input, same output
const again = await reviewIncentiveFitTool.run(base);
ok("run deterministic", JSON.stringify(again) === JSON.stringify(await reviewIncentiveFitTool.run(base)));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(reviewIncentiveFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in reviewIncentiveFitTool.outputExample));
ok("outputExample has no extra keys", Object.keys(reviewIncentiveFitTool.outputExample).length === schemaKeys.length);
ok("schema required covers all properties", reviewIncentiveFitTool.outputSchema.required.length === schemaKeys.length);
ok("outputExample numbers are numbers", ["organic_reviews", "extra_reviews", "incentive_cost", "conversion_lift_total_pct", "extra_orders", "revenue_gain", "net_monthly_gain", "roi_multiple"].every((k) => typeof reviewIncentiveFitTool.outputExample[k] === "number"));
const exampleRun = await reviewIncentiveFitTool.run(reviewIncentiveFitTool.validate(reviewIncentiveFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === reviewIncentiveFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("headline present", typeof exampleRun.headline === "string" && exampleRun.headline.startsWith("pay_for_reviews"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
