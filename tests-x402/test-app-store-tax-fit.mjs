// tests-x402/test-app-store-tax-fit.mjs — offline checks for x402-app-store-tax-fit
import { appStoreTaxFit, appStoreVerdict, appStoreTaxFitTool } from "../api/_lib/x402tools/x402-app-store-tax-fit.mjs";

const base = {
  app_subscribers: 900,
  monthly_price_usd: 15,
  store_cut_pct: 30,
  migration_cost_usd: 6000,
  web_checkout_fee_pct: 2.9,
  subscription_churn_monthly_pct: 5,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", appStoreTaxFitTool.slug === "x402-app-store-tax-fit");
ok("path", appStoreTaxFitTool.path === "/api/x402/x402-app-store-tax-fit");
ok("priceAtomic", appStoreTaxFitTool.priceAtomic === 2000);
ok("priceLabel", appStoreTaxFitTool.priceLabel === "0.002");
ok("description length <= 500", appStoreTaxFitTool.description.length <= 500);
ok("description has slug", appStoreTaxFitTool.description.includes("x402-app-store-tax-fit"));
ok("required is app_subscribers", appStoreTaxFitTool.required.length === 1 && appStoreTaxFitTool.required[0] === "app_subscribers");
ok("exampleQuery all strings", Object.values(appStoreTaxFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing subs", appStoreTaxFitTool.validate({}).error === "APP_SUBSCRIBERS_REQUIRED");
ok("blank subs", appStoreTaxFitTool.validate({ app_subscribers: " " }).error === "APP_SUBSCRIBERS_REQUIRED");
ok("subs zero", appStoreTaxFitTool.validate({ ...base, app_subscribers: 0 }).error === "APP_SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("subs negative", appStoreTaxFitTool.validate({ ...base, app_subscribers: -900 }).error === "APP_SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("subs non-integer", appStoreTaxFitTool.validate({ ...base, app_subscribers: 2.5 }).error === "APP_SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("price zero", appStoreTaxFitTool.validate({ ...base, monthly_price_usd: 0 }).error === "MONTHLY_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("price negative", appStoreTaxFitTool.validate({ ...base, monthly_price_usd: -15 }).error === "MONTHLY_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("store cut 0", appStoreTaxFitTool.validate({ ...base, store_cut_pct: 0 }).error === "STORE_CUT_PCT_INVALID (PERCENT BETWEEN 0 AND 100)");
ok("store cut 100", appStoreTaxFitTool.validate({ ...base, store_cut_pct: 100 }).error === "STORE_CUT_PCT_INVALID (PERCENT BETWEEN 0 AND 100)");
ok("migration negative", appStoreTaxFitTool.validate({ ...base, migration_cost_usd: -1 }).error === "MIGRATION_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("web fee negative", appStoreTaxFitTool.validate({ ...base, web_checkout_fee_pct: -2.9 }).error === "WEB_CHECKOUT_FEE_PCT_INVALID (PERCENT BETWEEN 0 AND 100)");
ok("churn negative", appStoreTaxFitTool.validate({ ...base, subscription_churn_monthly_pct: -5 }).error === "SUBSCRIPTION_CHURN_MONTHLY_PCT_INVALID (PERCENT BETWEEN 0 AND 100)");
ok("churn 100", appStoreTaxFitTool.validate({ ...base, subscription_churn_monthly_pct: 100 }).error === "SUBSCRIPTION_CHURN_MONTHLY_PCT_INVALID (PERCENT BETWEEN 0 AND 100)");
ok("valid passes", appStoreTaxFitTool.validate(base).ok === true);
ok("strings coerced", appStoreTaxFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.app_subscribers === 900);

// defaults
const defaults = appStoreTaxFitTool.validate({ app_subscribers: "10" }).value;
ok("default price 15", defaults.monthly_price_usd === 15);
ok("default store 30", defaults.store_cut_pct === 30);
ok("default migration 6000", defaults.migration_cost_usd === 6000);
ok("default web fee 2.9", defaults.web_checkout_fee_pct === 2.9);
ok("default churn 5", defaults.subscription_churn_monthly_pct === 5);

// hand fixture: mrr 900*15 = 13500; store 30% = 4050; web 2.9% = 391.50;
// saving 3658.50; payback r2(6000/3658.50) = 1.64; churn risk r2(900*5%*15) = 675 (migrate_web)
const r = appStoreTaxFit(base);
ok("mrr 13500", r.mrr === 13500);
ok("store_take 4050", r.store_take_monthly === 4050);
ok("web_take 391.5", r.web_take_monthly === 391.5);
ok("saving 3658.5", r.monthly_saving === 3658.5);
ok("payback 1.64", r.payback_months === 1.64);
ok("churn risk 675", r.churn_spike_risk_mrr === 675);
ok("fixture verdict migrate_web", r.verdict === "migrate_web");
ok("headline mentions 3658.50", r.headline.includes("3658.50"));
ok("money_note churn spike", r.money_note.includes("churn spike"));

// rounding: 777 subs x 12.49 -> mrr 9704.73; store 15% = 1455.71; web 3.1% = 300.85;
// saving 1154.86; payback r2(7777/1154.86) = 6.73; churn r2(777*4%*12.49) = 388.19
const rounding = appStoreTaxFit({ app_subscribers: 777, monthly_price_usd: 12.49, store_cut_pct: 15, migration_cost_usd: 7777, web_checkout_fee_pct: 3.1, subscription_churn_monthly_pct: 4 });
ok("rounding mrr", rounding.mrr === 9704.73);
ok("rounding store_take", rounding.store_take_monthly === 1455.71);
ok("rounding web_take", rounding.web_take_monthly === 300.85);
ok("rounding saving", rounding.monthly_saving === 1154.86);
ok("rounding payback", rounding.payback_months === 6.73);
ok("rounding churn risk", rounding.churn_spike_risk_mrr === 388.19);
ok("rounding verdict migrate_web", rounding.verdict === "migrate_web");

// payback boundary: saving 500, migration 4500 -> payback exactly 9: strict <9 fails, churn guard holds -> hybrid
const boundary = appStoreTaxFit({ app_subscribers: 100, monthly_price_usd: 20, store_cut_pct: 30, migration_cost_usd: 4500, web_checkout_fee_pct: 5, subscription_churn_monthly_pct: 5 });
ok("boundary payback 9", boundary.payback_months === 9);
ok("boundary verdict hybrid_checkout", boundary.verdict === "hybrid_checkout");
const justUnder = appStoreTaxFit({ app_subscribers: 100, monthly_price_usd: 20, store_cut_pct: 30, migration_cost_usd: 4400, web_checkout_fee_pct: 5, subscription_churn_monthly_pct: 5 });
ok("payback 8.8 migrate_web", justUnder.payback_months === 8.8 && justUnder.verdict === "migrate_web");

// churn-risk guard: payback fine (1.64) but churn spike 12825 >= saving*3 (10975.50) -> hybrid
const churnGuard = appStoreTaxFit({ ...base, subscription_churn_monthly_pct: 95 });
ok("churn guard risk 12825", churnGuard.churn_spike_risk_mrr === 12825);
ok("churn guard verdict hybrid_checkout", churnGuard.verdict === "hybrid_checkout");
ok("hybrid money_note both checkouts", churnGuard.money_note.includes("both checkouts"));

// stay_on_store: both gates fail (saving 13.50, payback r2(6000/13.50) = 444.44, churn 675 >= 40.50)
const stay = appStoreTaxFit({ ...base, store_cut_pct: 3, web_checkout_fee_pct: 2.9 });
ok("stay payback 444.44", stay.payback_months === 444.44);
ok("stay verdict", stay.verdict === "stay_on_store");
ok("stay money_note cheaper contract", stay.money_note.includes("cheaper contract"));

// zero saving edge: store cut equals web fee -> saving 0, payback null, stay
const zeroSaving = appStoreTaxFit({ ...base, store_cut_pct: 2.9, web_checkout_fee_pct: 2.9 });
ok("zero saving", zeroSaving.monthly_saving === 0);
ok("zero saving payback null", zeroSaving.payback_months === null);
ok("zero saving verdict stay", zeroSaving.verdict === "stay_on_store");
ok("zero saving no NaN churn", Number.isFinite(zeroSaving.churn_spike_risk_mrr));

// verdict helper boundaries (incl payback boundary 9 and churn-risk guard)
ok("verdict payback exactly 9 hybrid", appStoreVerdict(9, 100, 500) === "hybrid_checkout");
ok("verdict payback just under 9 migrate", appStoreVerdict(8.99, 100, 500) === "migrate_web");
ok("verdict payback past + churn past stay", appStoreVerdict(10, 1600, 500) === "stay_on_store");
ok("verdict payback ok + churn past hybrid", appStoreVerdict(8, 1600, 500) === "hybrid_checkout");
ok("verdict no saving stay", appStoreVerdict(null, 100, 0) === "stay_on_store");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(appStoreTaxFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in appStoreTaxFitTool.outputExample));
ok("outputExample numbers are numbers", ["mrr", "store_take_monthly", "web_take_monthly", "monthly_saving", "payback_months", "churn_spike_risk_mrr"].every((k) => typeof appStoreTaxFitTool.outputExample[k] === "number"));
const exampleRun = await appStoreTaxFitTool.run(appStoreTaxFitTool.validate(appStoreTaxFitTool.exampleQuery).value);
ok("example run matches outputExample", ["mrr", "store_take_monthly", "web_take_monthly", "monthly_saving", "payback_months", "churn_spike_risk_mrr", "verdict"].every((k) => exampleRun[k] === appStoreTaxFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("action says re-run", exampleRun.action.includes("re-run"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
