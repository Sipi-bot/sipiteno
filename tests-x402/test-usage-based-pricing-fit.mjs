// tests-x402/test-usage-based-pricing-fit.mjs — offline checks for x402-usage-based-pricing-fit
import { usageBasedPricingFit, usagePricingVerdict, usageBasedPricingFitTool } from "../api/_lib/x402tools/x402-usage-based-pricing-fit.mjs";

const base = {
  customers: 500,
  flat_price_usd: 100,
  avg_usage_units: 1000,
  usage_cost_per_unit_usd: 0.03,
  heavy_tail_pct: 5,
  heavy_tail_usage_multiple: 10,
  metering_cost_usd_monthly: 400,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", usageBasedPricingFitTool.slug === "x402-usage-based-pricing-fit");
ok("path", usageBasedPricingFitTool.path === "/api/x402/x402-usage-based-pricing-fit");
ok("priceAtomic", usageBasedPricingFitTool.priceAtomic === 2000);
ok("priceLabel", usageBasedPricingFitTool.priceLabel === "0.002");
ok("description length <= 500", usageBasedPricingFitTool.description.length <= 500);
ok("description has slug", usageBasedPricingFitTool.description.includes("x402-usage-based-pricing-fit"));
ok("required four", usageBasedPricingFitTool.required.length === 4 && ["customers", "flat_price_usd", "avg_usage_units", "usage_cost_per_unit_usd"].every((k) => usageBasedPricingFitTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(usageBasedPricingFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("tags agent-tools", usageBasedPricingFitTool.tags.includes("agent-tools"));

// validate errors
ok("missing customers", usageBasedPricingFitTool.validate({}).error === "CUSTOMERS_REQUIRED");
ok("blank customers", usageBasedPricingFitTool.validate({ customers: " " }).error === "CUSTOMERS_REQUIRED");
ok("customers zero", usageBasedPricingFitTool.validate({ ...base, customers: 0 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers negative", usageBasedPricingFitTool.validate({ ...base, customers: -5 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers non-integer", usageBasedPricingFitTool.validate({ ...base, customers: 1.5 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("missing flat price", usageBasedPricingFitTool.validate({ customers: 500 }).error === "FLAT_PRICE_USD_REQUIRED");
ok("flat price zero", usageBasedPricingFitTool.validate({ ...base, flat_price_usd: 0 }).error === "FLAT_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("flat price negative", usageBasedPricingFitTool.validate({ ...base, flat_price_usd: -10 }).error === "FLAT_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("missing avg usage", usageBasedPricingFitTool.validate({ customers: 500, flat_price_usd: 100 }).error === "AVG_USAGE_UNITS_REQUIRED");
ok("avg usage zero", usageBasedPricingFitTool.validate({ ...base, avg_usage_units: 0 }).error === "AVG_USAGE_UNITS_INVALID (POSITIVE NUMBER)");
ok("avg usage negative", usageBasedPricingFitTool.validate({ ...base, avg_usage_units: -3 }).error === "AVG_USAGE_UNITS_INVALID (POSITIVE NUMBER)");
ok("missing unit cost", usageBasedPricingFitTool.validate({ customers: 500, flat_price_usd: 100, avg_usage_units: 1000 }).error === "USAGE_COST_PER_UNIT_USD_REQUIRED");
ok("unit cost zero", usageBasedPricingFitTool.validate({ ...base, usage_cost_per_unit_usd: 0 }).error === "USAGE_COST_PER_UNIT_USD_INVALID (POSITIVE NUMBER)");
ok("unit cost negative", usageBasedPricingFitTool.validate({ ...base, usage_cost_per_unit_usd: -0.03 }).error === "USAGE_COST_PER_UNIT_USD_INVALID (POSITIVE NUMBER)");
ok("tail negative", usageBasedPricingFitTool.validate({ ...base, heavy_tail_pct: -1 }).error === "HEAVY_TAIL_PCT_INVALID (NUMBER 0..100)");
ok("tail over 100", usageBasedPricingFitTool.validate({ ...base, heavy_tail_pct: 150 }).error === "HEAVY_TAIL_PCT_INVALID (NUMBER 0..100)");
ok("multiple under 1", usageBasedPricingFitTool.validate({ ...base, heavy_tail_usage_multiple: 0.5 }).error === "HEAVY_TAIL_USAGE_MULTIPLE_INVALID (NUMBER >= 1)");
ok("multiple negative", usageBasedPricingFitTool.validate({ ...base, heavy_tail_usage_multiple: -2 }).error === "HEAVY_TAIL_USAGE_MULTIPLE_INVALID (NUMBER >= 1)");
ok("metering negative", usageBasedPricingFitTool.validate({ ...base, metering_cost_usd_monthly: -1 }).error === "METERING_COST_USD_MONTHLY_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", usageBasedPricingFitTool.validate(base).ok === true);
ok("strings coerced", usageBasedPricingFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers === 500);

// defaults
const defaults = usageBasedPricingFitTool.validate({ customers: "500", flat_price_usd: "100", avg_usage_units: "1000", usage_cost_per_unit_usd: "0.03" }).value;
ok("default tail 5", defaults.heavy_tail_pct === 5);
ok("default multiple 10", defaults.heavy_tail_usage_multiple === 10);
ok("default metering 0", defaults.metering_cost_usd_monthly === 0);
ok("explicit zero tail kept", usageBasedPricingFitTool.validate({ ...base, heavy_tail_pct: 0 }).value.heavy_tail_pct === 0);

// verdict helper boundaries
ok("usage > flat -> go_usage_based", usagePricingVerdict(10, 5, -100) === "go_usage_based");
ok("usage > flat wins even with profitable tail", usagePricingVerdict(10, 5, 50) === "go_usage_based");
ok("usage == flat -> not go", usagePricingVerdict(5, 5, -100) === "hybrid_tiers");
ok("usage < flat, tail unprofitable -> hybrid", usagePricingVerdict(4, 5, -100) === "hybrid_tiers");
ok("usage < flat, tail breakeven -> stay_flat", usagePricingVerdict(4, 5, 0) === "stay_flat");
ok("usage < flat, tail profitable -> stay_flat", usagePricingVerdict(4, 5, 10) === "stay_flat");
ok("usage > flat rescues underwater flat -> go_usage_based", usagePricingVerdict(4, -5, -100) === "go_usage_based");
ok("both underwater, usage worse -> stay_flat", usagePricingVerdict(-10, -5, -100) === "stay_flat");

// hand fixture (go_usage_based): 475 light + 25 heavy customers; heavy usage 10x
// total_units = 475000 + 250000 = 725000; serving 725000*0.03 = 21750
// flat: 500*100 = 50000 revenue, margin 28250 (56.50%); tail loss 2500 - 7500 = -5000
// usage: price r2(100/1000) = 0.1; churn 10% of 475 = 47.5; retained 677500 units
// revenue 67750; serving 20325; margin 67750 - 20325 - 400 = 47025 (69.41%); uplift 18775
const r = usageBasedPricingFit(base);
ok("total_units 725000", r.total_units === 725000);
ok("usage_price 0.1", r.usage_price_per_unit_usd === 0.1);
ok("serving_cost 21750", r.serving_cost_usd === 21750);
ok("flat_revenue 50000", r.flat_revenue_usd === 50000);
ok("flat_margin 28250", r.flat_margin_usd === 28250);
ok("flat_margin_pct 56.5", r.flat_margin_pct === 56.5);
ok("heavy_users_loss -5000", r.heavy_users_loss_usd === -5000);
ok("churned_light_users 47.5", r.churned_light_users === 47.5);
ok("usage_revenue 67750", r.usage_revenue_usd === 67750);
ok("usage_margin 47025", r.usage_margin_usd === 47025);
ok("usage_margin_pct 69.41", r.usage_margin_pct === 69.41);
ok("margin_uplift 18775", r.margin_uplift_usd === 18775);
ok("fixture verdict go_usage_based", r.verdict === "go_usage_based");
ok("headline mentions 28250", r.headline.includes("28250.00"));
ok("headline mentions 47025", r.headline.includes("47025.00"));
ok("headline mentions metering 400", r.headline.includes("400.00 USD metering"));
ok("money_note heavy tail", r.money_note.includes("heavy tail"));

// no heavy tail -> usage pricing cannot pay for itself (metering + churn eat it)
// tail 0: units 500000, serving 15000, flat margin 35000; churn 50;
// usage revenue 45000, serving 13500, margin 31100 -> stay_flat
const noTail = usageBasedPricingFit({ ...base, heavy_tail_pct: 0 });
ok("no-tail flat_margin 35000", noTail.flat_margin_usd === 35000);
ok("no-tail churned 50", noTail.churned_light_users === 50);
ok("no-tail usage_margin 31100", noTail.usage_margin_usd === 31100);
ok("no-tail heavy loss 0", noTail.heavy_users_loss_usd === 0);
ok("no-tail uplift -3900", noTail.margin_uplift_usd === -3900);
ok("no-tail verdict stay_flat", noTail.verdict === "stay_flat");

// metering cost flips go -> hybrid: same base but metering 20000/month
// usage margin 67750 - 20325 - 20000 = 27425 < flat 28250; tail still unprofitable
const meterFlip = usageBasedPricingFit({ ...base, metering_cost_usd_monthly: 20000 });
ok("meter-flip usage_margin 27425", meterFlip.usage_margin_usd === 27425);
ok("meter-flip uplift -825", meterFlip.margin_uplift_usd === -825);
ok("meter-flip verdict hybrid_tiers", meterFlip.verdict === "hybrid_tiers");
ok("meter-flip money_note tiers", meterFlip.money_note.includes("tiered caps"));

// hybrid_tiers branch: 950 light + 50 heavy (8x usage), metering 7000
// units 135000, serving 16200; flat margin 20000 - 16200 = 3800 (19%)
// tail loss 1000 - 4800 = -3800; churn 95; usage margin 25100 - 15060 - 7000 = 3040 < 3800
const hybrid = usageBasedPricingFit({ customers: 1000, flat_price_usd: 20, avg_usage_units: 100, usage_cost_per_unit_usd: 0.12, heavy_tail_pct: 5, heavy_tail_usage_multiple: 8, metering_cost_usd_monthly: 7000 });
ok("hybrid flat_margin 3800", hybrid.flat_margin_usd === 3800);
ok("hybrid flat_margin_pct 19", hybrid.flat_margin_pct === 19);
ok("hybrid heavy_users_loss -3800", hybrid.heavy_users_loss_usd === -3800);
ok("hybrid usage_margin 3040", hybrid.usage_margin_usd === 3040);
ok("hybrid usage_margin_pct 12.11", hybrid.usage_margin_pct === 12.11);
ok("hybrid uplift -760", hybrid.margin_uplift_usd === -760);
ok("hybrid verdict hybrid_tiers", hybrid.verdict === "hybrid_tiers");
ok("hybrid headline prefix", hybrid.headline.startsWith("hybrid_tiers:"));

// stay_flat branch: profitable tail (2% tail at 2x usage), cheap metering
// units 1020000, serving 10200; flat margin 39800 (79.60%); tail profit 1000 - 400 = 600
// churn 98; usage margin 46100 - 9220 - 300 = 36580 (79.35%); uplift -3220
const stay = usageBasedPricingFit({ customers: 1000, flat_price_usd: 50, avg_usage_units: 1000, usage_cost_per_unit_usd: 0.01, heavy_tail_pct: 2, heavy_tail_usage_multiple: 2, metering_cost_usd_monthly: 300 });
ok("stay flat_margin 39800", stay.flat_margin_usd === 39800);
ok("stay flat_margin_pct 79.6", stay.flat_margin_pct === 79.6);
ok("stay heavy_users_loss 600", stay.heavy_users_loss_usd === 600);
ok("stay usage_margin 36580", stay.usage_margin_usd === 36580);
ok("stay usage_margin_pct 79.35", stay.usage_margin_pct === 79.35);
ok("stay uplift -3220", stay.margin_uplift_usd === -3220);
ok("stay verdict stay_flat", stay.verdict === "stay_flat");
ok("stay money_note keep flat", stay.money_note.includes("keep flat pricing"));
ok("stay headline prefix", stay.headline.startsWith("stay_flat:"));

// rounding + underwater flat: 333 customers, 19.99 flat, 750 avg units, 0.023/unit
// heavy 23.31, light 309.69; units 345903.75; price r2(19.99/750) = 0.03
// flat margin -1299.12 (-19.52%); usage margin 2135.29 (22.06%) -> go, fix-cost note
const rounding = usageBasedPricingFit({ customers: 333, flat_price_usd: 19.99, avg_usage_units: 750, usage_cost_per_unit_usd: 0.023, heavy_tail_pct: 7, heavy_tail_usage_multiple: 6.5, metering_cost_usd_monthly: 123.45 });
ok("rounding total_units 345903.75", rounding.total_units === 345903.75);
ok("rounding usage_price 0.03", rounding.usage_price_per_unit_usd === 0.03);
ok("rounding serving 7955.79", rounding.serving_cost_usd === 7955.79);
ok("rounding flat_margin -1299.12", rounding.flat_margin_usd === -1299.12);
ok("rounding flat_margin_pct -19.52", rounding.flat_margin_pct === -19.52);
ok("rounding heavy loss -2147.66", rounding.heavy_users_loss_usd === -2147.66);
ok("rounding churned 30.97", rounding.churned_light_users === 30.97);
ok("rounding usage_revenue 9680.29", rounding.usage_revenue_usd === 9680.29);
ok("rounding usage_margin 2135.29", rounding.usage_margin_usd === 2135.29);
ok("rounding usage_margin_pct 22.06", rounding.usage_margin_pct === 22.06);
ok("rounding uplift 3434.41", rounding.margin_uplift_usd === 3434.41);
ok("rounding verdict go_usage_based", rounding.verdict === "go_usage_based");
ok("rounding money_note underwater", rounding.money_note.includes("underwater"));

// churn model: exactly 10% of light users, 0% of heavy users
const churnCheck = usageBasedPricingFit({ ...base, customers: 1000, heavy_tail_pct: 20 });
ok("churn 10% of light only", churnCheck.churned_light_users === 80);
ok("churn leaves heavy untouched (units 2800000)", churnCheck.total_units === 2800000);

// outputExample matches schema + live run on exampleQuery (EXACT)
const schemaKeys = Object.keys(usageBasedPricingFitTool.outputSchema.properties);
ok("schema keys all in outputExample", schemaKeys.every((k) => k in usageBasedPricingFitTool.outputExample));
ok("outputExample keys all in schema", Object.keys(usageBasedPricingFitTool.outputExample).every((k) => schemaKeys.includes(k)));
ok("outputExample numbers are numbers", ["total_units", "usage_price_per_unit_usd", "serving_cost_usd", "flat_revenue_usd", "flat_margin_usd", "flat_margin_pct", "heavy_users_loss_usd", "churned_light_users", "usage_revenue_usd", "usage_margin_usd", "usage_margin_pct", "margin_uplift_usd"].every((k) => typeof usageBasedPricingFitTool.outputExample[k] === "number"));
ok("exampleQuery covers all params", Object.keys(usageBasedPricingFitTool.exampleQuery).length === Object.keys(usageBasedPricingFitTool.params).length);
const exampleRun = await usageBasedPricingFitTool.run(usageBasedPricingFitTool.validate(usageBasedPricingFitTool.exampleQuery).value);
ok("example run matches outputExample EXACTLY", JSON.stringify(exampleRun) === JSON.stringify(usageBasedPricingFitTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

// determinism: same input twice -> byte-identical output
const again = await usageBasedPricingFitTool.run(usageBasedPricingFitTool.validate(usageBasedPricingFitTool.exampleQuery).value);
ok("deterministic", JSON.stringify(again) === JSON.stringify(exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
