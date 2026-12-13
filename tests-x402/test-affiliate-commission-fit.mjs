// tests-x402/test-affiliate-commission-fit.mjs — offline checks for x402-affiliate-commission-fit
import { affiliateCommissionFit, affiliateFitVerdict, affiliateCommissionFitTool } from "../api/_lib/x402tools/x402-affiliate-commission-fit.mjs";

const base = {
  affiliate_sales_monthly: 40000,
  aov_usd: 80,
  commission_pct: 6,
  affiliate_platform_cost_usd: 95,
  fraudulent_refund_pct: 6,
  margin_pct: 35,
  cannibalization_pct: 30,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", affiliateCommissionFitTool.slug === "x402-affiliate-commission-fit");
ok("path", affiliateCommissionFitTool.path === "/api/x402/x402-affiliate-commission-fit");
ok("priceAtomic", affiliateCommissionFitTool.priceAtomic === 2000);
ok("priceLabel", affiliateCommissionFitTool.priceLabel === "0.002");
ok("description length <= 500", affiliateCommissionFitTool.description.length <= 500);
ok("description has slug", affiliateCommissionFitTool.description.includes("x402-affiliate-commission-fit"));
ok("required trio", affiliateCommissionFitTool.required.length === 3 && affiliateCommissionFitTool.required.includes("affiliate_sales_monthly") && affiliateCommissionFitTool.required.includes("aov_usd") && affiliateCommissionFitTool.required.includes("commission_pct"));
ok("exampleQuery all strings", Object.values(affiliateCommissionFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has all 7 inputs", Object.keys(affiliateCommissionFitTool.exampleQuery).length === 7);

// validate errors
ok("missing sales", affiliateCommissionFitTool.validate({}).error === "AFFILIATE_SALES_MONTHLY_REQUIRED");
ok("blank sales", affiliateCommissionFitTool.validate({ affiliate_sales_monthly: " " }).error === "AFFILIATE_SALES_MONTHLY_REQUIRED");
ok("sales zero", affiliateCommissionFitTool.validate({ ...base, affiliate_sales_monthly: 0 }).error === "AFFILIATE_SALES_MONTHLY_INVALID (POSITIVE NUMBER)");
ok("sales negative", affiliateCommissionFitTool.validate({ ...base, affiliate_sales_monthly: -5 }).error === "AFFILIATE_SALES_MONTHLY_INVALID (POSITIVE NUMBER)");
ok("sales NaN", affiliateCommissionFitTool.validate({ ...base, affiliate_sales_monthly: "abc" }).error === "AFFILIATE_SALES_MONTHLY_INVALID (POSITIVE NUMBER)");
ok("missing aov", affiliateCommissionFitTool.validate({ affiliate_sales_monthly: 40000 }).error === "AOV_USD_REQUIRED");
ok("aov zero", affiliateCommissionFitTool.validate({ ...base, aov_usd: 0 }).error === "AOV_USD_INVALID (POSITIVE NUMBER)");
ok("aov negative", affiliateCommissionFitTool.validate({ ...base, aov_usd: -80 }).error === "AOV_USD_INVALID (POSITIVE NUMBER)");
ok("missing pct", affiliateCommissionFitTool.validate({ affiliate_sales_monthly: 40000, aov_usd: 80 }).error === "COMMISSION_PCT_REQUIRED");
ok("pct below 0", affiliateCommissionFitTool.validate({ ...base, commission_pct: -1 }).error === "COMMISSION_PCT_INVALID (0-100)");
ok("pct above 100", affiliateCommissionFitTool.validate({ ...base, commission_pct: 101 }).error === "COMMISSION_PCT_INVALID (0-100)");
ok("pct NaN", affiliateCommissionFitTool.validate({ ...base, commission_pct: "x" }).error === "COMMISSION_PCT_INVALID (0-100)");
ok("platform negative", affiliateCommissionFitTool.validate({ ...base, affiliate_platform_cost_usd: -1 }).error === "AFFILIATE_PLATFORM_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("fraud below 0", affiliateCommissionFitTool.validate({ ...base, fraudulent_refund_pct: -0.5 }).error === "FRAUDULENT_REFUND_PCT_INVALID (NUMBER 0..100)");
ok("fraud above 100", affiliateCommissionFitTool.validate({ ...base, fraudulent_refund_pct: 100.1 }).error === "FRAUDULENT_REFUND_PCT_INVALID (NUMBER 0..100)");
ok("margin above 100", affiliateCommissionFitTool.validate({ ...base, margin_pct: 150 }).error === "MARGIN_PCT_INVALID (NUMBER 0..100)");
ok("cannib above 100", affiliateCommissionFitTool.validate({ ...base, cannibalization_pct: 200 }).error === "CANNIBALIZATION_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", affiliateCommissionFitTool.validate(base).ok === true);
ok("strings coerced", affiliateCommissionFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.affiliate_sales_monthly === 40000);

// pct bounds: 0 and 100 are legal
ok("commission 0 valid", affiliateCommissionFitTool.validate({ ...base, commission_pct: 0 }).ok === true);
ok("fraud 100 valid", affiliateCommissionFitTool.validate({ ...base, fraudulent_refund_pct: 100 }).ok === true);
ok("cannib 100 valid", affiliateCommissionFitTool.validate({ ...base, cannibalization_pct: 100 }).ok === true);

// defaults
const defaults = affiliateCommissionFitTool.validate({ affiliate_sales_monthly: "1000", aov_usd: "50", commission_pct: "10" }).value;
ok("default platform 0", defaults.affiliate_platform_cost_usd === 0);
ok("default fraud 5", defaults.fraudulent_refund_pct === 5);
ok("default margin 35", defaults.margin_pct === 35);
ok("default cannib 30", defaults.cannibalization_pct === 30);

// hand fixture: 40000 x 6% = 2400 payout; fraud 6% -> 144; net 2256; platform 95;
// cost 2351; fraud sales 2400; cannib 12000, cannib margin 4200; incr 25600,
// margin 8960; profit 6609 (scale_affiliates: 6609 > 2 x 2351 = 4702)
const r = affiliateCommissionFit(base);
ok("orders 500", r.orders === 500);
ok("payout 2400", r.commission_payout_usd === 2400);
ok("fraud commission 144", r.fraud_commission_usd === 144);
ok("net commission 2256", r.net_commission_usd === 2256);
ok("platform 95", r.platform_cost_usd === 95);
ok("program cost 2351", r.program_cost_usd === 2351);
ok("fraud sales 2400", r.fraudulent_sales_usd === 2400);
ok("cannib sales 12000", r.cannibalized_sales_usd === 12000);
ok("cannib margin 4200", r.cannibalized_margin_usd === 4200);
ok("incremental sales 25600", r.incremental_sales_usd === 25600);
ok("incremental margin 8960", r.incremental_margin_usd === 8960);
ok("true profit 6609", r.true_incremental_profit_usd === 6609);
ok("fixture verdict scale_affiliates", r.verdict === "scale_affiliates");
ok("headline mentions 6,609.00", r.headline.includes("6609.00"));
ok("money_note buying vs renting", r.money_note.includes("buying sales, not renting"));
ok("action mentions re-run", typeof r.action === "string" && r.action.includes("re-run"));

// renegotiate: same shape, rate 15% -> payout 6000, fraud 360, net 5640, cost 5735;
// incr margin 8960; profit 3225 <= 2 x 5735 = 11470
const thin = affiliateCommissionFit({ ...base, commission_pct: 15 });
ok("thin payout 6000", thin.commission_payout_usd === 6000);
ok("thin fraud 360", thin.fraud_commission_usd === 360);
ok("thin net 5640", thin.net_commission_usd === 5640);
ok("thin cost 5735", thin.program_cost_usd === 5735);
ok("thin profit 3225", thin.true_incremental_profit_usd === 3225);
ok("thin verdict renegotiate_commission", thin.verdict === "renegotiate_commission");
ok("thin money_note rate lever", thin.money_note.includes("commission rate is the lever"));

// kill: cannibalization 100% -> no incremental sales, profit = -net commission
const rented = affiliateCommissionFit({ ...base, cannibalization_pct: 100 });
ok("rented incremental 0", rented.incremental_sales_usd === 0);
ok("rented margin 0", rented.incremental_margin_usd === 0);
ok("rented profit -2351", rented.true_incremental_profit_usd === -2351);
ok("rented verdict kill_program", rented.verdict === "kill_program");
ok("rented money_note renting", rented.money_note.includes("renting sales that would have happened anyway"));
ok("rented headline mentions organic", rented.headline.includes("organically"));

// all-fraud edge: 100% fraud -> commissions all lost, incremental zero
const allFraud = affiliateCommissionFit({ ...base, fraudulent_refund_pct: 100, cannibalization_pct: 0 });
ok("allFraud payout kept 2400", allFraud.commission_payout_usd === 2400);
ok("allFraud fraud commission 2400", allFraud.fraud_commission_usd === 2400);
ok("allFraud incremental 0", allFraud.incremental_sales_usd === 0);
ok("allFraud profit -95", allFraud.true_incremental_profit_usd === -95);
ok("allFraud kill_program", allFraud.verdict === "kill_program");

// zero-rate edge: 0% commission, no platform fee -> cost 0, profit = incremental margin
const free = affiliateCommissionFit({ ...base, commission_pct: 0, affiliate_platform_cost_usd: 0 });
ok("free payout 0", free.commission_payout_usd === 0);
ok("free cost 0", free.program_cost_usd === 0);
ok("free profit 8960", free.true_incremental_profit_usd === 8960);
ok("free verdict scale_affiliates", free.verdict === "scale_affiliates");

// defaults run fixture: 1000 sales, 50 aov, 10% -> payout 100, fraud 5, net 95,
// cost 95; fraud sales 50, cannib 300, margin 105; incr 650, margin 227.5;
// profit 132.5 <= 190 -> renegotiate_commission
const d = affiliateCommissionFit(defaults);
ok("defaults payout 100", d.commission_payout_usd === 100);
ok("defaults fraud commission 5", d.fraud_commission_usd === 5);
ok("defaults cost 95", d.program_cost_usd === 95);
ok("defaults incremental 650", d.incremental_sales_usd === 650);
ok("defaults profit 132.5", d.true_incremental_profit_usd === 132.5);
ok("defaults verdict renegotiate", d.verdict === "renegotiate_commission");

// verdict helper boundaries (profit vs 2x cost, strict >)
ok("profit 0 kill", affiliateFitVerdict(0, 100) === "kill_program");
ok("profit negative kill", affiliateFitVerdict(-10, 100) === "kill_program");
ok("profit 0.01 renegotiate", affiliateFitVerdict(0.01, 100) === "renegotiate_commission");
ok("profit == 2x cost renegotiate", affiliateFitVerdict(200, 100) === "renegotiate_commission");
ok("profit just under 2x renegotiate", affiliateFitVerdict(199.99, 100) === "renegotiate_commission");
ok("profit just over 2x scale", affiliateFitVerdict(200.01, 100) === "scale_affiliates");
ok("zero cost positive profit scale", affiliateFitVerdict(1, 0) === "scale_affiliates");

// rounding: 12345.67 sales, 61.73 aov, 13.5% -> payout 1666.67; fraud 3.5% -> 58.33;
// net 1608.34; platform 33.33 -> cost 1641.67; fraud sales 432.10; cannib 22.5% ->
// 2777.78, margin 1145.83; incr 9135.79, margin 3768.51; profit 2126.84
const rounding = affiliateCommissionFit({
  affiliate_sales_monthly: 12345.67, aov_usd: 61.73, commission_pct: 13.5,
  affiliate_platform_cost_usd: 33.33, fraudulent_refund_pct: 3.5, margin_pct: 41.25, cannibalization_pct: 22.5,
});
ok("rounding orders 199.99", rounding.orders === 199.99);
ok("rounding payout 1666.67", rounding.commission_payout_usd === 1666.67);
ok("rounding fraud commission 58.33", rounding.fraud_commission_usd === 58.33);
ok("rounding net 1608.34", rounding.net_commission_usd === 1608.34);
ok("rounding cost 1641.67", rounding.program_cost_usd === 1641.67);
ok("rounding fraud sales 432.10", rounding.fraudulent_sales_usd === 432.1);
ok("rounding cannib 2777.78", rounding.cannibalized_sales_usd === 2777.78);
ok("rounding cannib margin 1145.83", rounding.cannibalized_margin_usd === 1145.83);
ok("rounding incremental 9135.79", rounding.incremental_sales_usd === 9135.79);
ok("rounding margin 3768.51", rounding.incremental_margin_usd === 3768.51);
ok("rounding profit 2126.84", rounding.true_incremental_profit_usd === 2126.84);
ok("rounding verdict renegotiate", rounding.verdict === "renegotiate_commission");

// purity / determinism
const r2run = affiliateCommissionFit(base);
ok("run is deterministic", JSON.stringify(r) === JSON.stringify(r2run));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(affiliateCommissionFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in affiliateCommissionFitTool.outputExample));
ok("outputExample has no extra keys", Object.keys(affiliateCommissionFitTool.outputExample).every((k) => schemaKeys.includes(k)));
ok("outputExample verdict string", typeof affiliateCommissionFitTool.outputExample.verdict === "string");
ok("outputExample numbers are numbers", schemaKeys.filter((k) => k !== "verdict" && k !== "money_note" && k !== "headline" && k !== "action").every((k) => typeof affiliateCommissionFitTool.outputExample[k] === "number"));
const exampleRun = await affiliateCommissionFitTool.run(affiliateCommissionFitTool.validate(affiliateCommissionFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === affiliateCommissionFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("run output has no extra keys", Object.keys(exampleRun).every((k) => schemaKeys.includes(k)));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
