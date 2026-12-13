// tests-x402/test-churn-prediction-payback.mjs — offline checks for x402-churn-prediction-payback
import { churnPredictionPayback, churnPaybackVerdict, churnPredictionPaybackTool } from "../api/_lib/x402tools/x402-churn-prediction-payback.mjs";

const base = {
  customers: 800,
  arpu_usd: 49,
  monthly_churn_pct: 3.5,
  tool_cost_monthly_usd: 150,
  save_rate_uplift_pct: 25,
  intervention_cost_usd_per_save: 20,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", churnPredictionPaybackTool.slug === "x402-churn-prediction-payback");
ok("path", churnPredictionPaybackTool.path === "/api/x402/x402-churn-prediction-payback");
ok("method GET", churnPredictionPaybackTool.method === "GET");
ok("priceAtomic", churnPredictionPaybackTool.priceAtomic === 2000);
ok("priceLabel", churnPredictionPaybackTool.priceLabel === "0.002");
ok("description length <= 500", churnPredictionPaybackTool.description.length <= 500);
ok("description has slug", churnPredictionPaybackTool.description.includes("x402-churn-prediction-payback"));
ok("required four", churnPredictionPaybackTool.required.length === 4 && ["customers", "arpu_usd", "monthly_churn_pct", "tool_cost_monthly_usd"].every((k) => churnPredictionPaybackTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(churnPredictionPaybackTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery six params", Object.keys(churnPredictionPaybackTool.exampleQuery).length === 6);

// validate errors
ok("missing customers", churnPredictionPaybackTool.validate({}).error === "CUSTOMERS_REQUIRED");
ok("blank customers", churnPredictionPaybackTool.validate({ customers: " " }).error === "CUSTOMERS_REQUIRED");
ok("customers zero", churnPredictionPaybackTool.validate({ ...base, customers: 0 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers negative", churnPredictionPaybackTool.validate({ ...base, customers: -3 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers non-integer", churnPredictionPaybackTool.validate({ ...base, customers: 10.5 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("missing arpu", churnPredictionPaybackTool.validate({ customers: 800 }).error === "ARPU_USD_REQUIRED");
ok("arpu zero", churnPredictionPaybackTool.validate({ ...base, arpu_usd: 0 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("arpu negative", churnPredictionPaybackTool.validate({ ...base, arpu_usd: -49 }).error === "ARPU_USD_INVALID (POSITIVE NUMBER)");
ok("missing churn pct", churnPredictionPaybackTool.validate({ customers: 800, arpu_usd: 49 }).error === "MONTHLY_CHURN_PCT_REQUIRED");
ok("churn pct zero", churnPredictionPaybackTool.validate({ ...base, monthly_churn_pct: 0 }).error === "MONTHLY_CHURN_PCT_INVALID (NUMBER 0..100, EXCLUSIVE)");
ok("churn pct over 100", churnPredictionPaybackTool.validate({ ...base, monthly_churn_pct: 120 }).error === "MONTHLY_CHURN_PCT_INVALID (NUMBER 0..100, EXCLUSIVE)");
ok("missing tool cost", churnPredictionPaybackTool.validate({ customers: 800, arpu_usd: 49, monthly_churn_pct: 3.5 }).error === "TOOL_COST_MONTHLY_USD_REQUIRED");
ok("tool cost negative", churnPredictionPaybackTool.validate({ ...base, tool_cost_monthly_usd: -1 }).error === "TOOL_COST_MONTHLY_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("uplift negative", churnPredictionPaybackTool.validate({ ...base, save_rate_uplift_pct: -5 }).error === "SAVE_RATE_UPLIFT_PCT_INVALID (NUMBER 0..100)");
ok("uplift over 100", churnPredictionPaybackTool.validate({ ...base, save_rate_uplift_pct: 150 }).error === "SAVE_RATE_UPLIFT_PCT_INVALID (NUMBER 0..100)");
ok("intervention negative", churnPredictionPaybackTool.validate({ ...base, intervention_cost_usd_per_save: -20 }).error === "INTERVENTION_COST_USD_PER_SAVE_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", churnPredictionPaybackTool.validate(base).ok === true);
ok("strings coerced", churnPredictionPaybackTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers === 800);

// defaults
const defaults = churnPredictionPaybackTool.validate({ customers: "800", arpu_usd: "49", monthly_churn_pct: "3.5", tool_cost_monthly_usd: "150" }).value;
ok("default uplift 25", defaults.save_rate_uplift_pct === 25);
ok("default intervention 20", defaults.intervention_cost_usd_per_save === 20);

// verdict helper boundaries
ok("boundary churners just under 10 -> too_small", churnPaybackVerdict(9.99, 500) === "too_small_to_bother");
ok("boundary churners == 10 net positive -> buy", churnPaybackVerdict(10, 1) === "buy_prediction");
ok("boundary churners == 10 net zero -> manual", churnPaybackVerdict(10, 0) === "manual_watchlist");
ok("boundary churners == 10 net negative -> manual", churnPaybackVerdict(10, -1) === "manual_watchlist");

// hand fixture: 800*3.5% = 28 churners; reactive 10% = 2.8; proactive 35% = 9.8;
// incremental 7; revenue 7*49 = 343; cost 7*20+150 = 290; net 53 (buy_prediction)
const r = churnPredictionPayback(base);
ok("churners 28", r.churners_per_month === 28);
ok("reactive_saves 2.8", r.reactive_saves === 2.8);
ok("proactive_saves 9.8", r.proactive_saves === 9.8);
ok("incremental_saves 7", r.incremental_saves === 7);
ok("incremental_revenue 343", r.incremental_revenue_usd === 343);
ok("incremental_cost 290", r.incremental_cost_usd === 290);
ok("net 53", r.net_monthly_usd === 53);
ok("fixture verdict buy_prediction", r.verdict === "buy_prediction");
ok("headline mentions 28.00", r.headline.includes("28.00"));
ok("headline mentions +53.00", r.headline.includes("+53.00"));
ok("money_note mentions lift", r.money_note.includes("early-warning lift"));

// uplift cap: 10+100 clamps to 100% save rate
const cap = churnPredictionPayback({ ...base, save_rate_uplift_pct: 100 });
ok("cap proactive saves 28", cap.proactive_saves === 28);
ok("cap incremental 25.2", cap.incremental_saves === 25.2);
ok("cap revenue 1234.8", cap.incremental_revenue_usd === 1234.8);
ok("cap net 580.8", cap.net_monthly_usd === 580.8);
ok("cap verdict buy_prediction", cap.verdict === "buy_prediction");

// manual_watchlist branch: 400*2.5% = 10 churners; reactive 1; proactive 3.5;
// incremental 2.5; revenue 122.5; cost 2.5*20+150 = 200; net -77.5
const manual = churnPredictionPayback({ customers: 400, arpu_usd: 49, monthly_churn_pct: 2.5, tool_cost_monthly_usd: 150, save_rate_uplift_pct: 25, intervention_cost_usd_per_save: 20 });
ok("manual churners 10", manual.churners_per_month === 10);
ok("manual net -77.5", manual.net_monthly_usd === -77.5);
ok("manual verdict", manual.verdict === "manual_watchlist");
ok("manual money_note watchlist", manual.money_note.includes("watchlist"));
ok("manual headline negative net", manual.headline.includes("-77.50"));

// too_small_to_bother: 200*0.5% = 1 churner even with net positive
const small = churnPredictionPayback({ customers: 200, arpu_usd: 49, monthly_churn_pct: 0.5, tool_cost_monthly_usd: 0, save_rate_uplift_pct: 25, intervention_cost_usd_per_save: 0 });
ok("small churners 1", small.churners_per_month === 1);
ok("small net positive still too small", small.net_monthly_usd === 12.25);
ok("small verdict", small.verdict === "too_small_to_bother");
ok("small money_note spreadsheet", small.money_note.includes("spreadsheet"));
ok("small headline spreadsheet", small.headline.includes("spreadsheet"));

// zero uplift: prediction adds nothing, tool fee is pure loss
const zeroUplift = churnPredictionPayback({ ...base, save_rate_uplift_pct: 0 });
ok("zero uplift incremental 0", zeroUplift.incremental_saves === 0);
ok("zero uplift revenue 0", zeroUplift.incremental_revenue_usd === 0);
ok("zero uplift net -150", zeroUplift.net_monthly_usd === -150);
ok("zero uplift manual_watchlist", zeroUplift.verdict === "manual_watchlist");

// free program: zero tool and intervention cost, net equals revenue
const free = churnPredictionPayback({ ...base, tool_cost_monthly_usd: 0, intervention_cost_usd_per_save: 0 });
ok("free cost 0", free.incremental_cost_usd === 0);
ok("free net 343", free.net_monthly_usd === 343);
ok("free verdict buy_prediction", free.verdict === "buy_prediction");

// rounding: 777*1.7% -> r2(13.209) = 13.21 churners; reactive r4(1.321);
// proactive 41% -> r4(5.4161); incremental 4.0951; revenue r2(225.2305) = 225.23;
// cost r2(4.0951*12+95) = 144.14; net 81.09
const rounding = churnPredictionPayback({ customers: 777, arpu_usd: 55, monthly_churn_pct: 1.7, tool_cost_monthly_usd: 95, save_rate_uplift_pct: 31, intervention_cost_usd_per_save: 12 });
ok("rounding churners 13.21", rounding.churners_per_month === 13.21);
ok("rounding reactive 1.321", rounding.reactive_saves === 1.321);
ok("rounding proactive 5.4161", rounding.proactive_saves === 5.4161);
ok("rounding incremental 4.0951", rounding.incremental_saves === 4.0951);
ok("rounding revenue 225.23", rounding.incremental_revenue_usd === 225.23);
ok("rounding cost 144.14", rounding.incremental_cost_usd === 144.14);
ok("rounding net 81.09", rounding.net_monthly_usd === 81.09);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(churnPredictionPaybackTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in churnPredictionPaybackTool.outputExample));
ok("outputExample numbers are numbers", ["churners_per_month", "reactive_saves", "proactive_saves", "incremental_saves", "incremental_revenue_usd", "incremental_cost_usd", "net_monthly_usd"].every((k) => typeof churnPredictionPaybackTool.outputExample[k] === "number"));
const exampleRun = await churnPredictionPaybackTool.run(churnPredictionPaybackTool.validate(churnPredictionPaybackTool.exampleQuery).value);
ok("example run matches outputExample", ["churners_per_month", "reactive_saves", "proactive_saves", "incremental_saves", "incremental_revenue_usd", "incremental_cost_usd", "net_monthly_usd", "verdict"].every((k) => exampleRun[k] === churnPredictionPaybackTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("run is deterministic", JSON.stringify(await churnPredictionPaybackTool.run(churnPredictionPaybackTool.validate(churnPredictionPaybackTool.exampleQuery).value)) === JSON.stringify(exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
