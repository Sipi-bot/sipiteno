// tests-x402/test-loyalty-points-fit.mjs — offline checks for x402-loyalty-points-fit
import { loyaltyPointsFit, loyaltyVerdict, loyaltyPointsFitTool } from "../api/_lib/x402tools/x402-loyalty-points-fit.mjs";

const base = {
  customers: 2000,
  repeat_rate_pct: 30,
  points_back_pct: 5,
  avg_order_value_usd: 60,
  redemption_rate_pct: 60,
  program_cost_usd: 150,
  lift_on_repeat_pct: 10,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", loyaltyPointsFitTool.slug === "x402-loyalty-points-fit");
ok("path", loyaltyPointsFitTool.path === "/api/x402/x402-loyalty-points-fit");
ok("priceAtomic", loyaltyPointsFitTool.priceAtomic === 2000);
ok("priceLabel", loyaltyPointsFitTool.priceLabel === "0.002");
ok("description length <= 500", loyaltyPointsFitTool.description.length <= 500);
ok("description has slug", loyaltyPointsFitTool.description.includes("x402-loyalty-points-fit"));
ok("required quad", loyaltyPointsFitTool.required.length === 4 && ["customers", "repeat_rate_pct", "points_back_pct", "avg_order_value_usd"].every((k) => loyaltyPointsFitTool.required.includes(k)));
ok("exampleQuery all strings", Object.values(loyaltyPointsFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing customers", loyaltyPointsFitTool.validate({}).error === "CUSTOMERS_REQUIRED");
ok("blank customers", loyaltyPointsFitTool.validate({ customers: " " }).error === "CUSTOMERS_REQUIRED");
ok("customers zero", loyaltyPointsFitTool.validate({ ...base, customers: 0 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers negative", loyaltyPointsFitTool.validate({ ...base, customers: -10 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers non-integer", loyaltyPointsFitTool.validate({ ...base, customers: 2.5 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("missing repeat_rate", loyaltyPointsFitTool.validate({ customers: 2000 }).error === "REPEAT_RATE_PCT_REQUIRED");
ok("repeat_rate zero", loyaltyPointsFitTool.validate({ ...base, repeat_rate_pct: 0 }).error === "REPEAT_RATE_PCT_INVALID (NUMBER 0 < x <= 100)");
ok("repeat_rate over 100", loyaltyPointsFitTool.validate({ ...base, repeat_rate_pct: 120 }).error === "REPEAT_RATE_PCT_INVALID (NUMBER 0 < x <= 100)");
ok("missing points_back", loyaltyPointsFitTool.validate({ customers: 2000, repeat_rate_pct: 30 }).error === "POINTS_BACK_PCT_REQUIRED");
ok("points_back negative", loyaltyPointsFitTool.validate({ ...base, points_back_pct: -1 }).error === "POINTS_BACK_PCT_INVALID (NUMBER 0..100)");
ok("points_back over 100", loyaltyPointsFitTool.validate({ ...base, points_back_pct: 101 }).error === "POINTS_BACK_PCT_INVALID (NUMBER 0..100)");
ok("missing aov", loyaltyPointsFitTool.validate({ customers: 2000, repeat_rate_pct: 30, points_back_pct: 5 }).error === "AVG_ORDER_VALUE_USD_REQUIRED");
ok("aov zero", loyaltyPointsFitTool.validate({ ...base, avg_order_value_usd: 0 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("aov negative", loyaltyPointsFitTool.validate({ ...base, avg_order_value_usd: -60 }).error === "AVG_ORDER_VALUE_USD_INVALID (POSITIVE NUMBER)");
ok("redemption negative", loyaltyPointsFitTool.validate({ ...base, redemption_rate_pct: -5 }).error === "REDEMPTION_RATE_PCT_INVALID (NUMBER 0..100)");
ok("redemption over 100", loyaltyPointsFitTool.validate({ ...base, redemption_rate_pct: 140 }).error === "REDEMPTION_RATE_PCT_INVALID (NUMBER 0..100)");
ok("program cost negative", loyaltyPointsFitTool.validate({ ...base, program_cost_usd: -1 }).error === "PROGRAM_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("lift negative", loyaltyPointsFitTool.validate({ ...base, lift_on_repeat_pct: -10 }).error === "LIFT_ON_REPEAT_PCT_INVALID (NUMBER 0..100)");
ok("lift over 100", loyaltyPointsFitTool.validate({ ...base, lift_on_repeat_pct: 200 }).error === "LIFT_ON_REPEAT_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", loyaltyPointsFitTool.validate(base).ok === true);
ok("strings coerced", loyaltyPointsFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers === 2000);

// defaults
const defaults = loyaltyPointsFitTool.validate({ customers: "500", repeat_rate_pct: "40", points_back_pct: "2", avg_order_value_usd: "25" }).value;
ok("default redemption 60", defaults.redemption_rate_pct === 60);
ok("default program cost 0", defaults.program_cost_usd === 0);
ok("default lift 10", defaults.lift_on_repeat_pct === 10);

// hand fixture: 2000*30% = 600 repeat orders; base revenue 36000;
// lift 10% -> 60 orders, 3600 revenue; total revenue 39600; liability 39600*5% = 1980;
// redeemed 1980*60% = 1188; spend 1188+150 = 1338; net 3600-1338 = 2262; roi 2262/1338*100 = 169.06
const r = loyaltyPointsFit(base);
ok("repeat_orders 600", r.repeat_orders === 600);
ok("lift_orders 60", r.lift_orders === 60);
ok("lift_revenue 3600", r.lift_revenue_usd === 3600);
ok("points_liability 1980", r.points_liability_usd === 1980);
ok("redeemed_cost 1188", r.redeemed_cost_usd === 1188);
ok("program_cost 150", r.program_cost_usd === 150);
ok("total_spend 1338", r.total_spend_usd === 1338);
ok("net 2262", r.net_usd === 2262);
ok("roi 169.06", r.roi === 169.06);
ok("fixture verdict fund_loyalty", r.verdict === "fund_loyalty");
ok("headline mentions 1980.00", r.headline.includes("1980.00"));
ok("headline mentions 1338.00", r.headline.includes("1338.00"));
ok("money_note fund", r.money_note.includes("fund it"));

// redemption-rate sweep: liability fixed at 1980, redemption moves cash burn
const noRedemption = loyaltyPointsFit({ ...base, redemption_rate_pct: 0 });
ok("0% redemption redeemed 0", noRedemption.redeemed_cost_usd === 0);
ok("0% redemption spend is program cost", noRedemption.total_spend_usd === 150);
ok("0% redemption net 3450", noRedemption.net_usd === 3450);
const fullRedemption = loyaltyPointsFit({ ...base, redemption_rate_pct: 100 });
ok("100% redemption redeemed 1980", fullRedemption.redeemed_cost_usd === 1980);
ok("100% redemption still fund_loyalty", fullRedemption.verdict === "fund_loyalty");

// lift drives revenue: 0% lift -> net = -1230 (skip), 50% lift -> 300 orders
const zeroLift = loyaltyPointsFit({ ...base, lift_on_repeat_pct: 0 });
ok("zero lift orders 0", zeroLift.lift_orders === 0);
ok("zero lift revenue 0", zeroLift.lift_revenue_usd === 0);
ok("zero lift liability on base only", zeroLift.points_liability_usd === 1800);
ok("zero lift net -1230", zeroLift.net_usd === -1230);
ok("zero lift skip_program", zeroLift.verdict === "skip_program");
const bigLift = loyaltyPointsFit({ ...base, lift_on_repeat_pct: 50 });
ok("50% lift orders 300", bigLift.lift_orders === 300);
ok("50% lift revenue 18000", bigLift.lift_revenue_usd === 18000);
ok("50% lift verdict fund_loyalty", bigLift.verdict === "fund_loyalty");

// cashback_instead branch: net positive but roi under 25%
// 400 customers, 10% repeat -> 40 orders; aov 30 -> base rev 1200; lift 10% -> 4 orders, 120 rev;
// liability 1320*10% = 132; redemption 50% -> 66; program 40; spend 106; net 120-106 = 14;
// roi r2(14/106*100) = 13.21 -> cashback_instead
const cashback = loyaltyPointsFit({ customers: 400, repeat_rate_pct: 10, points_back_pct: 10, avg_order_value_usd: 30, redemption_rate_pct: 50, program_cost_usd: 40, lift_on_repeat_pct: 10 });
ok("cashback net 14", cashback.net_usd === 14);
ok("cashback roi 13.21", cashback.roi === 13.21);
ok("cashback verdict", cashback.verdict === "cashback_instead");
ok("cashback money_note", cashback.money_note.includes("cashback"));
ok("cashback action has spend", cashback.action.includes("106.00"));

// skip_program branch: lift revenue cannot cover spend
const skip = loyaltyPointsFit({ customers: 100, repeat_rate_pct: 10, points_back_pct: 10, avg_order_value_usd: 10, redemption_rate_pct: 100, program_cost_usd: 100, lift_on_repeat_pct: 10 });
ok("skip repeat_orders 10", skip.repeat_orders === 10);
ok("skip lift_orders 1", skip.lift_orders === 1);
ok("skip liability 11", skip.points_liability_usd === 11);
ok("skip spend 111", skip.total_spend_usd === 111);
ok("skip net -101", skip.net_usd === -101);
ok("skip verdict", skip.verdict === "skip_program");
ok("skip money_note", skip.money_note.includes("cannot cover"));

// exact breakeven: net == 0 -> skip (nothing to fund)
// 100 customers, 20% repeat -> 20 orders; aov 50 -> base 1000; lift 20% -> 4 orders, 200 rev;
// liability 1200*10% = 120; redemption 100% -> 120; program 80; spend 200; net 0
const breakeven = loyaltyPointsFit({ customers: 100, repeat_rate_pct: 20, points_back_pct: 10, avg_order_value_usd: 50, redemption_rate_pct: 100, program_cost_usd: 80, lift_on_repeat_pct: 20 });
ok("breakeven net 0", breakeven.net_usd === 0);
ok("breakeven skip_program", breakeven.verdict === "skip_program");
ok("breakeven money_note exact", breakeven.money_note.includes("zero incremental"));

// zero spend edge: points_back 0, program 0 -> free lift -> fund_loyalty with roi 0
const free = loyaltyPointsFit({ ...base, points_back_pct: 0, program_cost_usd: 0 });
ok("free spend 0", free.total_spend_usd === 0);
ok("free net equals lift revenue", free.net_usd === free.lift_revenue_usd && free.net_usd > 0);
ok("free verdict fund_loyalty", free.verdict === "fund_loyalty");
ok("free roi 0", free.roi === 0);

// verdict helper boundaries
ok("boundary net 0 -> skip", loyaltyVerdict(0, 500, 10) === "skip_program");
ok("boundary net negative -> skip", loyaltyVerdict(-1, 500, 10) === "skip_program");
ok("boundary roi 25 -> fund", loyaltyVerdict(1, 25, 10) === "fund_loyalty");
ok("boundary roi just under 25 -> cashback", loyaltyVerdict(1, 24.99, 10) === "cashback_instead");
ok("boundary zero spend -> fund", loyaltyVerdict(1, 0, 0) === "fund_loyalty");

// rounding: 1234 customers, 17.5% repeat -> r2(215.95) orders; base rev r2(215.95*33.33)=7197.46;
// lift 12.5% -> r2(26.99) orders, rev r2(26.99*33.33)=899.58; liability r2((7197.46+899.58)*3.25/100)=263.16 (fp);
// redemption 45% -> r2(118.42); program 22.22; spend 140.64; net r2(899.58-140.64)=758.94; roi r2(758.94/140.64*100)=539.63
const rounding = loyaltyPointsFit({ customers: 1234, repeat_rate_pct: 17.5, points_back_pct: 3.25, avg_order_value_usd: 33.33, redemption_rate_pct: 45, program_cost_usd: 22.22, lift_on_repeat_pct: 12.5 });
ok("rounding repeat_orders 215.95", rounding.repeat_orders === 215.95);
ok("rounding lift_orders 26.99", rounding.lift_orders === 26.99);
ok("rounding lift_revenue 899.58", rounding.lift_revenue_usd === 899.58);
ok("rounding liability 263.16", rounding.points_liability_usd === 263.16);
ok("rounding redeemed 118.42", rounding.redeemed_cost_usd === 118.42);
ok("rounding spend 140.64", rounding.total_spend_usd === 140.64);
ok("rounding net 758.94", rounding.net_usd === 758.94);
ok("rounding roi 539.63", rounding.roi === 539.63);
ok("all outputs r2-clean", [rounding.repeat_orders, rounding.lift_orders, rounding.lift_revenue_usd, rounding.points_liability_usd, rounding.redeemed_cost_usd, rounding.total_spend_usd, rounding.net_usd, rounding.roi].every((x) => Math.round(x * 100) / 100 === x));

// determinism: same input, same output
const again = loyaltyPointsFit(base);
ok("deterministic", JSON.stringify(again) === JSON.stringify(r));

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(loyaltyPointsFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in loyaltyPointsFitTool.outputExample));
ok("outputExample numbers are numbers", ["repeat_orders", "lift_orders", "lift_revenue_usd", "points_liability_usd", "redeemed_cost_usd", "program_cost_usd", "total_spend_usd", "net_usd", "roi"].every((k) => typeof loyaltyPointsFitTool.outputExample[k] === "number"));
const exampleRun = await loyaltyPointsFitTool.run(loyaltyPointsFitTool.validate(loyaltyPointsFitTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === loyaltyPointsFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
