// tests-x402/test-channel-payback-fit.mjs — offline checks for x402-channel-payback-fit
import { channelPaybackFit, paybackVerdict, channelPaybackFitTool } from "../api/_lib/x402tools/x402-channel-payback-fit.mjs";

const base = {
  monthly_spend_usd: 5000,
  customers_per_month: 250,
  arpu_usd: 60,
  gross_margin_pct: 70,
  churn_months_avg: 24,
  ramp_months: 1,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", channelPaybackFitTool.slug === "x402-channel-payback-fit");
ok("path", channelPaybackFitTool.path === "/api/x402/x402-channel-payback-fit");
ok("priceAtomic", channelPaybackFitTool.priceAtomic === 2000);
ok("priceLabel", channelPaybackFitTool.priceLabel === "0.002");
ok("description length <= 500", channelPaybackFitTool.description.length <= 500);
ok("description has slug", channelPaybackFitTool.description.includes("x402-channel-payback-fit"));
ok("required pair", channelPaybackFitTool.required.length === 2 && channelPaybackFitTool.required.includes("monthly_spend_usd") && channelPaybackFitTool.required.includes("customers_per_month"));
ok("exampleQuery all strings", Object.values(channelPaybackFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing spend", channelPaybackFitTool.validate({}).error === "MONTHLY_SPEND_USD_REQUIRED");
ok("blank spend", channelPaybackFitTool.validate({ monthly_spend_usd: " " }).error === "MONTHLY_SPEND_USD_REQUIRED");
ok("spend zero", channelPaybackFitTool.validate({ ...base, monthly_spend_usd: 0 }).error === "MONTHLY_SPEND_USD_INVALID (POSITIVE NUMBER)");
ok("spend negative", channelPaybackFitTool.validate({ ...base, monthly_spend_usd: -5000 }).error === "MONTHLY_SPEND_USD_INVALID (POSITIVE NUMBER)");
ok("spend NaN", channelPaybackFitTool.validate({ ...base, monthly_spend_usd: "abc" }).error === "MONTHLY_SPEND_USD_INVALID (POSITIVE NUMBER)");
ok("missing customers", channelPaybackFitTool.validate({ monthly_spend_usd: 5000 }).error === "CUSTOMERS_PER_MONTH_REQUIRED");
ok("blank customers", channelPaybackFitTool.validate({ monthly_spend_usd: 5000, customers_per_month: "" }).error === "CUSTOMERS_PER_MONTH_REQUIRED");
ok("customers zero", channelPaybackFitTool.validate({ ...base, customers_per_month: 0 }).error === "CUSTOMERS_PER_MONTH_INVALID (POSITIVE NUMBER)");
ok("customers negative", channelPaybackFitTool.validate({ ...base, customers_per_month: -250 }).error === "CUSTOMERS_PER_MONTH_INVALID (POSITIVE NUMBER)");
ok("customers NaN", channelPaybackFitTool.validate({ ...base, customers_per_month: "xyz" }).error === "CUSTOMERS_PER_MONTH_INVALID (POSITIVE NUMBER)");
ok("arpu zero", channelPaybackFitTool.validate({ ...base, arpu_usd: 0 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("arpu negative", channelPaybackFitTool.validate({ ...base, arpu_usd: -60 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("margin negative", channelPaybackFitTool.validate({ ...base, gross_margin_pct: -1 }).error === "GROSS_MARGIN_PCT_INVALID (NUMBER 0..100)");
ok("margin over 100", channelPaybackFitTool.validate({ ...base, gross_margin_pct: 101 }).error === "GROSS_MARGIN_PCT_INVALID (NUMBER 0..100)");
ok("churn zero", channelPaybackFitTool.validate({ ...base, churn_months_avg: 0 }).error === "CHURN_MONTHS_AVG_INVALID (POSITIVE NUMBER)");
ok("churn negative", channelPaybackFitTool.validate({ ...base, churn_months_avg: -12 }).error === "CHURN_MONTHS_AVG_INVALID (POSITIVE NUMBER)");
ok("ramp negative", channelPaybackFitTool.validate({ ...base, ramp_months: -1 }).error === "RAMP_MONTHS_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", channelPaybackFitTool.validate(base).ok === true);
ok("strings coerced", channelPaybackFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers_per_month === 250);

// defaults
const defaults = channelPaybackFitTool.validate({ monthly_spend_usd: "800", customers_per_month: "8" }).value;
ok("default arpu 100", defaults.arpu_usd === 100);
ok("default margin 70", defaults.gross_margin_pct === 70);
ok("default churn 24", defaults.churn_months_avg === 24);
ok("default ramp 0", defaults.ramp_months === 0);

// hand fixture: 5000/250 = cac 20; 60*70% = margin 42; ltv 42*24 = 1008;
// payback r2(1 + 20/42) = 1.48 -> scale_channel
const r = channelPaybackFit(base);
ok("monthly_spend 5000", r.monthly_spend === 5000);
ok("customers 250", r.customers === 250);
ok("cac 20", r.cac === 20);
ok("margin_per_customer 42", r.margin_per_customer === 42);
ok("adjusted_ltv 1008", r.adjusted_ltv === 1008);
ok("payback 1.48", r.payback_months === 1.48);
ok("fixture verdict scale_channel", r.verdict === "scale_channel");
ok("headline mentions 20.00", r.headline.includes("20.00"));
ok("headline mentions 1.48", r.headline.includes("1.48"));
ok("money_note contribution", r.money_note.includes("42.00"));
ok("money_note churn window", r.money_note.includes("24-month churn window"));

// ramp moves payback across the 6-month bar: same unit economics, ramp 6
// payback r2(6 + 20/42) = 6.48 -> tune_cac
const rampy = channelPaybackFit({ ...base, ramp_months: 6 });
ok("ramp payback 6.48", rampy.payback_months === 6.48);
ok("ramp pushes to tune_cac", rampy.verdict === "tune_cac");
ok("ramp headline shows 6.48", rampy.headline.includes("6.48"));

// no ramp: payback r2(20/42) = 0.48
const noRamp = channelPaybackFit({ ...base, ramp_months: 0 });
ok("no-ramp payback 0.48", noRamp.payback_months === 0.48);
ok("no-ramp scale_channel", noRamp.verdict === "scale_channel");

// tune_cac branch: 6000/20 = cac 300; 50*60% = margin 30; ramp 0 -> payback 10
const tune = channelPaybackFit({ monthly_spend_usd: 6000, customers_per_month: 20, arpu_usd: 50, gross_margin_pct: 60, churn_months_avg: 24, ramp_months: 0 });
ok("tune cac 300", tune.cac === 300);
ok("tune margin 30", tune.margin_per_customer === 30);
ok("tune payback 10", tune.payback_months === 10);
ok("tune verdict", tune.verdict === "tune_cac");
ok("tune money_note working capital", tune.money_note.includes("working capital"));
ok("tune action attack CAC", tune.action.includes("attack CAC"));

// kill_channel branch via slow payback: 12000/10 = cac 1200; 100*50% = margin 50; payback 24
const kill = channelPaybackFit({ monthly_spend_usd: 12000, customers_per_month: 10, arpu_usd: 100, gross_margin_pct: 50, churn_months_avg: 24, ramp_months: 0 });
ok("kill cac 1200", kill.cac === 1200);
ok("kill payback 24", kill.payback_months === 24);
ok("kill verdict", kill.verdict === "kill_channel");
ok("kill money_note redeploy", kill.money_note.includes("redeploy"));
ok("kill headline past 12", kill.headline.includes("past 12 months"));

// kill_channel via zero margin: gm 0 -> contribution 0, payback unreachable
const zeroMargin = channelPaybackFit({ ...base, gross_margin_pct: 0 });
ok("zero margin contribution 0", zeroMargin.margin_per_customer === 0);
ok("zero margin adjusted_ltv 0", zeroMargin.adjusted_ltv === 0);
ok("zero margin payback 0", zeroMargin.payback_months === 0);
ok("zero margin verdict kill", zeroMargin.verdict === "kill_channel");
ok("zero margin money_note never pay back", zeroMargin.money_note.includes("never pay back"));
ok("zero margin headline no margin", zeroMargin.headline.includes("no margin, no payback"));

// verdict helper boundaries
ok("boundary payback 6 -> scale", paybackVerdict(6, 10) === "scale_channel");
ok("boundary 6.01 -> tune", paybackVerdict(6.01, 10) === "tune_cac");
ok("boundary payback 12 -> tune", paybackVerdict(12, 10) === "tune_cac");
ok("boundary 12.01 -> kill", paybackVerdict(12.01, 10) === "kill_channel");
ok("boundary margin 0 -> kill", paybackVerdict(3, 0) === "kill_channel");
ok("boundary negative margin -> kill", paybackVerdict(3, -5) === "kill_channel");
ok("boundary 0 payback -> scale", paybackVerdict(0, 10) === "scale_channel");

// margin pct 100 doubles contribution: 60*100% = 60 margin -> payback r2(1 + 20/60) = 1.33
const fullMargin = channelPaybackFit({ ...base, gross_margin_pct: 100 });
ok("full margin contribution 60", fullMargin.margin_per_customer === 60);
ok("full margin payback 1.33", fullMargin.payback_months === 1.33);

// rounding: 3333.33/7 = 476.19 cac; 33.33*85% = r2(28.3305) = 28.33 margin;
// payback r2(0.5 + 476.19/28.33) = r2(17.3066...) = 17.31
const rounding = channelPaybackFit({ monthly_spend_usd: 3333.33, customers_per_month: 7, arpu_usd: 33.33, gross_margin_pct: 85, churn_months_avg: 18, ramp_months: 0.5 });
ok("rounding cac 476.19", rounding.cac === 476.19);
ok("rounding margin 28.33", rounding.margin_per_customer === 28.33);
ok("rounding adjusted_ltv 509.94", rounding.adjusted_ltv === 509.94);
ok("rounding payback 17.31", rounding.payback_months === 17.31);
ok("rounding verdict kill", rounding.verdict === "kill_channel");

// fractional customers: 1000/12.5 = 80 cac
const fractional = channelPaybackFit({ monthly_spend_usd: 1000, customers_per_month: 12.5, arpu_usd: 40, gross_margin_pct: 75, churn_months_avg: 30, ramp_months: 0 });
ok("fractional cac 80", fractional.cac === 80);
ok("fractional margin 30", fractional.margin_per_customer === 30);
ok("fractional payback 2.67", fractional.payback_months === 2.67);

// determinism: same input twice, identical output
const again = channelPaybackFit(base);
ok("deterministic verdict", again.verdict === r.verdict);
ok("deterministic payback", again.payback_months === r.payback_months);
ok("deterministic headline", again.headline === r.headline);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(channelPaybackFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in channelPaybackFitTool.outputExample));
ok("schema required complete", channelPaybackFitTool.outputSchema.required.length === schemaKeys.length);
ok("outputExample numbers are numbers", ["monthly_spend", "customers", "cac", "margin_per_customer", "adjusted_ltv", "payback_months"].every((k) => typeof channelPaybackFitTool.outputExample[k] === "number"));
const exampleRun = await channelPaybackFitTool.run(channelPaybackFitTool.validate(channelPaybackFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === channelPaybackFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("money_note cfo tone", exampleRun.money_note.startsWith("channel payback:"));
ok("validate exampleQuery ok", channelPaybackFitTool.validate(channelPaybackFitTool.exampleQuery).ok === true);

// run() via tool object wraps pure fn
ok("tool run is pure wrapper", JSON.stringify(await channelPaybackFitTool.run(channelPaybackFitTool.validate(base).value)) === JSON.stringify(r));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
