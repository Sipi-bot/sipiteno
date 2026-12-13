// tests-x402/test-abtest-runtime-cost.mjs — offline checks for x402-abtest-runtime-cost
import { abtestCost, abtestVerdict, abtestCostTool } from "../api/_lib/x402tools/x402-abtest-runtime-cost.mjs";

const base = {
  monthly_visitors: 30000,
  baseline_conversion_pct: 2.5,
  mde_pct_relative: 10,
  variants: 2,
  revenue_per_conversion_usd: 50,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", abtestCostTool.slug === "x402-abtest-runtime-cost");
ok("path", abtestCostTool.path === "/api/x402/x402-abtest-runtime-cost");
ok("priceAtomic", abtestCostTool.priceAtomic === 2000);
ok("priceLabel", abtestCostTool.priceLabel === "0.002");
ok("serviceName", abtestCostTool.serviceName === "Sipiteno A/B Test Runtime Cost");
ok("tags", abtestCostTool.tags.includes("agent-tools") && abtestCostTool.tags.includes("microsaas-analog"));
ok("description length <= 500", abtestCostTool.description.length <= 500);
ok("description has slug", abtestCostTool.description.includes("x402-abtest-runtime-cost"));
ok("required triple", abtestCostTool.required.length === 3 && abtestCostTool.required.includes("monthly_visitors") && abtestCostTool.required.includes("baseline_conversion_pct") && abtestCostTool.required.includes("mde_pct_relative"));
ok("exampleQuery all strings", Object.values(abtestCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing visitors", abtestCostTool.validate({}).error === "MONTHLY_VISITORS_REQUIRED");
ok("blank visitors", abtestCostTool.validate({ monthly_visitors: " " }).error === "MONTHLY_VISITORS_REQUIRED");
ok("visitors zero", abtestCostTool.validate({ ...base, monthly_visitors: 0 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("visitors non-integer", abtestCostTool.validate({ ...base, monthly_visitors: 100.5 }).error === "MONTHLY_VISITORS_INVALID (INTEGER >= 1)");
ok("baseline missing", abtestCostTool.validate({ ...base, baseline_conversion_pct: undefined }).error === "BASELINE_CONVERSION_PCT_REQUIRED");
ok("baseline zero", abtestCostTool.validate({ ...base, baseline_conversion_pct: 0 }).error === "BASELINE_CONVERSION_PCT_INVALID (NUMBER > 0 AND <= 100)");
ok("baseline > 100", abtestCostTool.validate({ ...base, baseline_conversion_pct: 101 }).error === "BASELINE_CONVERSION_PCT_INVALID (NUMBER > 0 AND <= 100)");
ok("mde missing", abtestCostTool.validate({ ...base, mde_pct_relative: undefined }).error === "MDE_PCT_RELATIVE_REQUIRED");
ok("mde zero", abtestCostTool.validate({ ...base, mde_pct_relative: 0 }).error === "MDE_PCT_RELATIVE_INVALID (POSITIVE NUMBER)");
ok("mde negative", abtestCostTool.validate({ ...base, mde_pct_relative: -5 }).error === "MDE_PCT_RELATIVE_INVALID (POSITIVE NUMBER)");
ok("variants < 2", abtestCostTool.validate({ ...base, variants: 1 }).error === "VARIANTS_INVALID (INTEGER >= 2)");
ok("variants non-integer", abtestCostTool.validate({ ...base, variants: 2.5 }).error === "VARIANTS_INVALID (INTEGER >= 2)");
ok("revenue negative", abtestCostTool.validate({ ...base, revenue_per_conversion_usd: -1 }).error === "REVENUE_PER_CONVERSION_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", abtestCostTool.validate(base).ok === true);
ok("strings coerced", abtestCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.monthly_visitors === 30000);

// defaults
const defaults = abtestCostTool.validate({ monthly_visitors: "30000", baseline_conversion_pct: "2.5", mde_pct_relative: "10" }).value;
ok("default variants 2", defaults.variants === 2);
ok("default revenue 50", defaults.revenue_per_conversion_usd === 50);

// hand fixture = exampleQuery: base 0.025, mde 10% rel ->
// n = ceil(16*0.024375/(0.0025^2)) = 62400; days = ceil(124800/1000) = 125 (ceil math)
// oc = 1000*125*0.025*50*0.5*0.5 = 39062.5; baseline = 30000*0.025*50 = 37500; pct 104.17 (skip_test)
const r = abtestCost(base);
ok("n_per_variant 62400", r.n_per_variant === 62400);
ok("days ceil 124.8 -> 125", r.days === 125);
ok("opportunity_cost 39062.5", r.opportunity_cost_usd === 39062.5);
ok("baseline revenue 37500", r.baseline_monthly_revenue_usd === 37500);
ok("cost_pct 104.17", r.cost_pct === 104.17);
ok("fixture verdict skip_test", r.verdict === "skip_test");
ok("headline mentions 104.17%", r.headline.includes("104.17%"));
ok("money_note dead conversions", r.money_note.includes("losing variants"));

// ceil math on n_per_variant: base 3, mde 10 -> 16*0.0291/9e-6 = 51733.33 -> 51734
const ceilN = abtestCost({ ...base, baseline_conversion_pct: 3 });
ok("n_per_variant ceil 51734", ceilN.n_per_variant === 51734);

// test_worth_it: 100k visitors, base 5, mde 20 -> n 7600, days ceil(4.56)=5, pct 4.17
const worth = abtestCost({ monthly_visitors: 100000, baseline_conversion_pct: 5, mde_pct_relative: 20, variants: 2, revenue_per_conversion_usd: 50 });
ok("worth n 7600", worth.n_per_variant === 7600);
ok("worth days ceil 4.56 -> 5", worth.days === 5);
ok("worth verdict", worth.verdict === "test_worth_it");

// shorten_test: 93600 visitors, base 2.5, mde 10 -> days ceil(40)=40, pct 33.33
const shorten = abtestCost({ monthly_visitors: 93600, baseline_conversion_pct: 2.5, mde_pct_relative: 10, variants: 2, revenue_per_conversion_usd: 50 });
ok("shorten days 40", shorten.days === 40);
ok("shorten pct 33.33", shorten.cost_pct === 33.33);
ok("shorten verdict", shorten.verdict === "shorten_test");

// borderline: 149760 visitors, base 2.5, mde 10 -> days 25, pct 20.83 (<= 50, <= 30 days)
const borderline = abtestCost({ monthly_visitors: 149760, baseline_conversion_pct: 2.5, mde_pct_relative: 10, variants: 2, revenue_per_conversion_usd: 50 });
ok("borderline days 25", borderline.days === 25);
ok("borderline pct 20.83", borderline.cost_pct === 20.83);
ok("borderline verdict", borderline.verdict === "borderline");

// verdict helper boundaries
ok("pct 20 days 30 worth", abtestVerdict(20, 30) === "test_worth_it");
ok("pct 20 days 31 shorten", abtestVerdict(20, 31) === "shorten_test");
ok("pct 50.01 skip", abtestVerdict(50.01, 40) === "skip_test");
ok("pct 20.01 days 10 borderline", abtestVerdict(20.01, 10) === "borderline");

// zero revenue: no dead-conversion drag -> -1 sentinel, still cheap in time terms
const noRev = abtestCost({ ...base, revenue_per_conversion_usd: 0 });
ok("revenue 0 sentinel", noRev.cost_pct === -1);
ok("revenue 0 oc is 0", noRev.opportunity_cost_usd === 0);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(abtestCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in abtestCostTool.outputExample));
ok("outputExample numbers are numbers", ["n_per_variant", "days", "opportunity_cost_usd", "baseline_monthly_revenue_usd", "cost_pct"].every((k) => typeof abtestCostTool.outputExample[k] === "number"));
const exampleRun = await abtestCostTool.run(abtestCostTool.validate(abtestCostTool.exampleQuery).value);
ok("example run matches outputExample", ["n_per_variant", "days", "opportunity_cost_usd", "baseline_monthly_revenue_usd", "cost_pct", "verdict"].every((k) => exampleRun[k] === abtestCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
