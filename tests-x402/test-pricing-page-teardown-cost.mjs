// tests-x402/test-pricing-page-teardown-cost.mjs — offline checks for x402-pricing-page-teardown-cost
import { pricingPageTeardownCost, pricingTeardownVerdict, pricingPageTeardownCostTool } from "../api/_lib/x402tools/x402-pricing-page-teardown-cost.mjs";

const base = {
  monthly_pricing_visitors: 20000,
  visitor_to_trial_pct: 12,
  trial_to_paid_pct: 25,
  price_usd: 29,
  current_upgrade_pct: 10,
  teardown_uplift_pct: 35,
  test_cost_usd: 200,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", pricingPageTeardownCostTool.slug === "x402-pricing-page-teardown-cost");
ok("path", pricingPageTeardownCostTool.path === "/api/x402/x402-pricing-page-teardown-cost");
ok("priceAtomic", pricingPageTeardownCostTool.priceAtomic === 2000);
ok("priceLabel", pricingPageTeardownCostTool.priceLabel === "0.002");
ok("description length <= 500", pricingPageTeardownCostTool.description.length <= 500);
ok("description has slug", pricingPageTeardownCostTool.description.includes("x402-pricing-page-teardown-cost"));
ok("required set of 5", pricingPageTeardownCostTool.required.length === 5
  && ["monthly_pricing_visitors", "visitor_to_trial_pct", "trial_to_paid_pct", "price_usd", "test_cost_usd"].every((k) => pricingPageTeardownCostTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(pricingPageTeardownCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("params documented for all 7 inputs", ["monthly_pricing_visitors", "visitor_to_trial_pct", "trial_to_paid_pct", "price_usd", "test_cost_usd", "current_upgrade_pct", "teardown_uplift_pct"].every((k) => k in pricingPageTeardownCostTool.params));

// validate errors
ok("missing visitors", pricingPageTeardownCostTool.validate({}).error === "MONTHLY_PRICING_VISITORS_REQUIRED");
ok("blank visitors", pricingPageTeardownCostTool.validate({ monthly_pricing_visitors: " " }).error === "MONTHLY_PRICING_VISITORS_REQUIRED");
ok("visitors zero", pricingPageTeardownCostTool.validate({ ...base, monthly_pricing_visitors: 0 }).error === "MONTHLY_PRICING_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors negative", pricingPageTeardownCostTool.validate({ ...base, monthly_pricing_visitors: -10 }).error === "MONTHLY_PRICING_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors non-integer", pricingPageTeardownCostTool.validate({ ...base, monthly_pricing_visitors: 2.5 }).error === "MONTHLY_PRICING_VISITORS_INVALID (INTEGER >= 1)");
ok("missing visitor_to_trial", pricingPageTeardownCostTool.validate({ monthly_pricing_visitors: 20000 }).error === "VISITOR_TO_TRIAL_PCT_REQUIRED");
ok("visitor_to_trial negative", pricingPageTeardownCostTool.validate({ ...base, visitor_to_trial_pct: -1 }).error === "VISITOR_TO_TRIAL_PCT_INVALID (NUMBER 0..100)");
ok("visitor_to_trial over 100", pricingPageTeardownCostTool.validate({ ...base, visitor_to_trial_pct: 101 }).error === "VISITOR_TO_TRIAL_PCT_INVALID (NUMBER 0..100)");
ok("missing trial_to_paid", pricingPageTeardownCostTool.validate({ monthly_pricing_visitors: 20000, visitor_to_trial_pct: 12 }).error === "TRIAL_TO_PAID_PCT_REQUIRED");
ok("trial_to_paid negative", pricingPageTeardownCostTool.validate({ ...base, trial_to_paid_pct: -5 }).error === "TRIAL_TO_PAID_PCT_INVALID (NUMBER 0..100)");
ok("trial_to_paid over 100", pricingPageTeardownCostTool.validate({ ...base, trial_to_paid_pct: 150 }).error === "TRIAL_TO_PAID_PCT_INVALID (NUMBER 0..100)");
ok("missing price", pricingPageTeardownCostTool.validate({ monthly_pricing_visitors: 20000, visitor_to_trial_pct: 12, trial_to_paid_pct: 25 }).error === "PRICE_USD_REQUIRED");
ok("price zero", pricingPageTeardownCostTool.validate({ ...base, price_usd: 0 }).error === "PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("price negative", pricingPageTeardownCostTool.validate({ ...base, price_usd: -29 }).error === "PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("missing test cost", pricingPageTeardownCostTool.validate({ monthly_pricing_visitors: 20000, visitor_to_trial_pct: 12, trial_to_paid_pct: 25, price_usd: 29 }).error === "TEST_COST_USD_REQUIRED");
ok("test cost zero", pricingPageTeardownCostTool.validate({ ...base, test_cost_usd: 0 }).error === "TEST_COST_USD_INVALID (POSITIVE NUMBER)");
ok("current_upgrade negative", pricingPageTeardownCostTool.validate({ ...base, current_upgrade_pct: -1 }).error === "CURRENT_UPGRADE_PCT_INVALID (NUMBER 0..100)");
ok("current_upgrade over 100", pricingPageTeardownCostTool.validate({ ...base, current_upgrade_pct: 120 }).error === "CURRENT_UPGRADE_PCT_INVALID (NUMBER 0..100)");
ok("uplift negative", pricingPageTeardownCostTool.validate({ ...base, teardown_uplift_pct: -5 }).error === "TEARDOWN_UPLIFT_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", pricingPageTeardownCostTool.validate(base).ok === true);
ok("strings coerced", pricingPageTeardownCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_pricing_visitors === 20000);

// defaults
const defaults = pricingPageTeardownCostTool.validate({
  monthly_pricing_visitors: "5000", visitor_to_trial_pct: "10", trial_to_paid_pct: "20", price_usd: "19", test_cost_usd: "150",
}).value;
ok("default current_upgrade 10", defaults.current_upgrade_pct === 10);
ok("default uplift 35", defaults.teardown_uplift_pct === 35);

// hand fixture: 20000*12% = 2400 trials; *25% = 600 paid; *10% = 60 upgrades; *29 = 1740;
// after 10*1.35 = 13.5% -> 81 upgrades -> 2349; delta 609; net 409; roi 3.05x (run_teardown)
const r = pricingPageTeardownCost(base);
ok("visitors echoed 20000", r.monthly_pricing_visitors === 20000);
ok("trials 2400", r.trials === 2400);
ok("paid 600", r.paid_customers === 600);
ok("current_upgrades 60", r.current_upgrades === 60);
ok("current_revenue 1740", r.current_monthly_revenue === 1740);
ok("upgraded_pct_after 13.5", r.upgraded_pct_after === 13.5);
ok("upgrades_after 81", r.upgrades_after === 81);
ok("revenue_after 2349", r.revenue_after === 2349);
ok("delta 609", r.monthly_revenue_delta === 609);
ok("net 409", r.net_gain_month_one === 409);
ok("roi 3.05", r.roi_multiple === 3.05);
ok("fixture verdict run_teardown", r.verdict === "run_teardown");
ok("headline mentions 1740.00", r.headline.includes("1740.00"));
ok("headline mentions 2349.00", r.headline.includes("2349.00"));
ok("headline mentions 3.05x", r.headline.includes("3.05x"));
ok("money_note mentions test budgets", r.money_note.includes("test budgets"));
ok("action mentions layout", r.action.includes("layout"));

// queue_behind_bigger_tests branch: delta > 0 but under 3x test cost
// 8000 visitors -> 960 trials, 240 paid, 24 upgrades, 696; after 32.4 -> 939.6; delta 243.6 < 600
const queue = pricingPageTeardownCost({ ...base, monthly_pricing_visitors: 8000 });
ok("queue current_revenue 696", queue.current_monthly_revenue === 696);
ok("queue upgrades_after 32.4", queue.upgrades_after === 32.4);
ok("queue delta 243.6", queue.monthly_revenue_delta === 243.6);
ok("queue net 43.6", queue.net_gain_month_one === 43.6);
ok("queue roi 1.22", queue.roi_multiple === 1.22);
ok("queue verdict", queue.verdict === "queue_behind_bigger_tests");
ok("queue money_note bigger levers", queue.money_note.includes("price-point or packaging"));
ok("queue headline under the bar", queue.headline.includes("under the 3x bar"));

// skip_test branch: uplift 0 -> delta 0 -> skip despite paid customers
const skip = pricingPageTeardownCost({ ...base, teardown_uplift_pct: 0 });
ok("skip delta 0", skip.monthly_revenue_delta === 0);
ok("skip net -200", skip.net_gain_month_one === -200);
ok("skip roi 0", skip.roi_multiple === 0);
ok("skip verdict", skip.verdict === "skip_test");
ok("skip money_note layout polish", skip.money_note.includes("layout polish"));
ok("skip action mentions re-run", skip.action.includes("re-run"));

// verdict helper boundary logic
ok("boundary delta == 3x test -> run", pricingTeardownVerdict(600, 200) === "run_teardown");
ok("boundary delta just under 3x -> queue", pricingTeardownVerdict(599.99, 200) === "queue_behind_bigger_tests");
ok("boundary delta == 0 -> skip", pricingTeardownVerdict(0, 200) === "skip_test");
ok("boundary delta negative -> skip", pricingTeardownVerdict(-10, 200) === "skip_test");
ok("boundary delta 0.01 -> queue", pricingTeardownVerdict(0.01, 200) === "queue_behind_bigger_tests");

// boundary via run: test_cost 203 puts delta 609 exactly at 3x (609 >= 609)
const atBar = pricingPageTeardownCost({ ...base, test_cost_usd: 203 });
ok("at-bar verdict run_teardown", atBar.verdict === "run_teardown");
ok("at-bar roi 3.0", atBar.roi_multiple === 3);
const justUnder = pricingPageTeardownCost({ ...base, test_cost_usd: 203.01 });
ok("just-under verdict queue", justUnder.verdict === "queue_behind_bigger_tests");
ok("just-under net 405.99", justUnder.net_gain_month_one === 405.99);

// upgrade-rate cap: 90% + 100% relative uplift capped at 100%
// 1000 visitors -> 100 trials, 25 paid, 22.5 upgrades, 652.5; capped 25 -> 725; delta 72.5
const capped = pricingPageTeardownCost({ monthly_pricing_visitors: 1000, visitor_to_trial_pct: 10, trial_to_paid_pct: 25, price_usd: 29, current_upgrade_pct: 90, teardown_uplift_pct: 100, test_cost_usd: 100 });
ok("capped after_pct 100", capped.upgraded_pct_after === 100);
ok("capped upgrades_after 25", capped.upgrades_after === 25);
ok("capped revenue_after 725", capped.revenue_after === 725);
ok("capped delta 72.5", capped.monthly_revenue_delta === 72.5);
ok("capped verdict queue", capped.verdict === "queue_behind_bigger_tests");

// zero funnel guard: 0% visitor->trial yields no revenue and skip_test
const zero = pricingPageTeardownCost({ monthly_pricing_visitors: 5000, visitor_to_trial_pct: 0, trial_to_paid_pct: 25, price_usd: 29, current_upgrade_pct: 10, teardown_uplift_pct: 35, test_cost_usd: 100 });
ok("zero trials 0", zero.trials === 0);
ok("zero paid 0", zero.paid_customers === 0);
ok("zero revenue 0", zero.current_monthly_revenue === 0);
ok("zero delta 0", zero.monthly_revenue_delta === 0);
ok("zero verdict skip", zero.verdict === "skip_test");

// rounding: 3741 visitors, 12.35% -> r4(462.0135); *23.7% -> 109.4972 paid; *9.45% -> 10.3475 upgrades
// * 17.33 -> 179.32; after 12.04875% -> 13.193 -> 228.63; delta 49.31; net -5.69; roi 0.9 -> queue
const rounding = pricingPageTeardownCost({ monthly_pricing_visitors: 3741, visitor_to_trial_pct: 12.35, trial_to_paid_pct: 23.7, price_usd: 17.33, current_upgrade_pct: 9.45, teardown_uplift_pct: 27.5, test_cost_usd: 55 });
ok("rounding trials r4", rounding.trials === 462.0135);
ok("rounding paid r4", rounding.paid_customers === 109.4972);
ok("rounding upgrades r4", rounding.current_upgrades === 10.3475);
ok("rounding current_revenue r2", rounding.current_monthly_revenue === 179.32);
ok("rounding after_pct approx 12.04875", Math.abs(rounding.upgraded_pct_after - 12.04875) < 1e-9);
ok("rounding upgrades_after r4", rounding.upgrades_after === 13.193);
ok("rounding revenue_after r2", rounding.revenue_after === 228.63);
ok("rounding delta 49.31", rounding.monthly_revenue_delta === 49.31);
ok("rounding net -5.69", rounding.net_gain_month_one === -5.69);
ok("rounding roi 0.9", rounding.roi_multiple === 0.9);
ok("rounding verdict queue", rounding.verdict === "queue_behind_bigger_tests");

// uplift actually moves revenue monotonically (0% vs 35% vs 100% on same funnel)
const u0 = pricingPageTeardownCost({ ...base, teardown_uplift_pct: 0 });
const u35 = pricingPageTeardownCost({ ...base, teardown_uplift_pct: 35 });
const u100 = pricingPageTeardownCost({ ...base, teardown_uplift_pct: 100 });
ok("uplift monotone revenue", u0.revenue_after < u35.revenue_after && u35.revenue_after < u100.revenue_after);
ok("uplift 100 pct math", u100.upgraded_pct_after === 20 && u100.upgrades_after === 120 && u100.revenue_after === 3480);

// pure deterministic: same input twice gives identical output
ok("deterministic run", JSON.stringify(pricingPageTeardownCost(base)) === JSON.stringify(pricingPageTeardownCost(base)));

// outputExample matches schema + live run on exampleQuery (EXACT deep match)
const schemaKeys = Object.keys(pricingPageTeardownCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in pricingPageTeardownCostTool.outputExample));
ok("schema required covers all keys", schemaKeys.every((k) => pricingPageTeardownCostTool.outputSchema.required.includes(k)));
const numericKeys = ["monthly_pricing_visitors", "trials", "paid_customers", "current_upgrades", "current_monthly_revenue", "upgraded_pct_after", "upgrades_after", "revenue_after", "monthly_revenue_delta", "net_gain_month_one", "roi_multiple"];
ok("outputExample numbers are numbers", numericKeys.every((k) => typeof pricingPageTeardownCostTool.outputExample[k] === "number"));
const exampleRun = await pricingPageTeardownCostTool.run(pricingPageTeardownCostTool.validate(pricingPageTeardownCostTool.exampleQuery).value);
ok("example run matches outputExample EXACTLY", JSON.stringify(exampleRun) === JSON.stringify(pricingPageTeardownCostTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("money_note present", typeof exampleRun.money_note === "string" && exampleRun.money_note.length > 20);
ok("headline present", typeof exampleRun.headline === "string" && exampleRun.headline.length > 20);
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
