// tests-x402/test-free-shipping-threshold-fit.mjs — offline checks for x402-free-shipping-threshold-fit
import { freeShippingThresholdFit, thresholdVerdict, freeShippingThresholdFitTool } from "../api/_lib/x402tools/x402-free-shipping-threshold-fit.mjs";

const base = {
  orders_monthly: 4000,
  aov_usd: 60,
  current_ship_cost_usd: 7.5,
  threshold_usd: 75,
  aov_lift_pct: 15,
  take_rate_pct: 30,
  margin_pct: 40,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", freeShippingThresholdFitTool.slug === "x402-free-shipping-threshold-fit");
ok("path", freeShippingThresholdFitTool.path === "/api/x402/x402-free-shipping-threshold-fit");
ok("priceAtomic", freeShippingThresholdFitTool.priceAtomic === 2000);
ok("priceLabel", freeShippingThresholdFitTool.priceLabel === "0.002");
ok("description length <= 500", freeShippingThresholdFitTool.description.length <= 500);
ok("description has slug", freeShippingThresholdFitTool.description.includes("x402-free-shipping-threshold-fit"));
ok("required trio", freeShippingThresholdFitTool.required.length === 3 && freeShippingThresholdFitTool.required.includes("orders_monthly") && freeShippingThresholdFitTool.required.includes("aov_usd") && freeShippingThresholdFitTool.required.includes("current_ship_cost_usd"));
ok("exampleQuery all strings", Object.values(freeShippingThresholdFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing orders", freeShippingThresholdFitTool.validate({}).error === "ORDERS_MONTHLY_REQUIRED");
ok("blank orders", freeShippingThresholdFitTool.validate({ orders_monthly: " " }).error === "ORDERS_MONTHLY_REQUIRED");
ok("orders zero", freeShippingThresholdFitTool.validate({ ...base, orders_monthly: 0 }).error === "ORDERS_MONTHLY_INVALID (INTEGER >= 1)");
ok("orders negative", freeShippingThresholdFitTool.validate({ ...base, orders_monthly: -10 }).error === "ORDERS_MONTHLY_INVALID (INTEGER >= 1)");
ok("orders non-integer", freeShippingThresholdFitTool.validate({ ...base, orders_monthly: 2.5 }).error === "ORDERS_MONTHLY_INVALID (INTEGER >= 1)");
ok("missing aov", freeShippingThresholdFitTool.validate({ orders_monthly: 4000 }).error === "AOV_USD_REQUIRED");
ok("aov zero", freeShippingThresholdFitTool.validate({ ...base, aov_usd: 0 }).error === "AOV_USD_INVALID (POSITIVE NUMBER)");
ok("aov negative", freeShippingThresholdFitTool.validate({ ...base, aov_usd: -60 }).error === "AOV_USD_INVALID (POSITIVE NUMBER)");
ok("missing ship cost", freeShippingThresholdFitTool.validate({ orders_monthly: 4000, aov_usd: 60 }).error === "CURRENT_SHIP_COST_USD_REQUIRED");
ok("ship cost zero", freeShippingThresholdFitTool.validate({ ...base, current_ship_cost_usd: 0 }).error === "CURRENT_SHIP_COST_USD_INVALID (POSITIVE NUMBER)");
ok("ship cost negative", freeShippingThresholdFitTool.validate({ ...base, current_ship_cost_usd: -7.5 }).error === "CURRENT_SHIP_COST_USD_INVALID (POSITIVE NUMBER)");
ok("threshold zero", freeShippingThresholdFitTool.validate({ ...base, threshold_usd: 0 }).error === "THRESHOLD_USD_INVALID (POSITIVE NUMBER)");
ok("threshold negative", freeShippingThresholdFitTool.validate({ ...base, threshold_usd: -5 }).error === "THRESHOLD_USD_INVALID (POSITIVE NUMBER)");
ok("lift negative", freeShippingThresholdFitTool.validate({ ...base, aov_lift_pct: -5 }).error === "AOV_LIFT_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("take negative", freeShippingThresholdFitTool.validate({ ...base, take_rate_pct: -1 }).error === "TAKE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("take over 100", freeShippingThresholdFitTool.validate({ ...base, take_rate_pct: 120 }).error === "TAKE_RATE_PCT_INVALID (NUMBER 0..100)");
ok("margin negative", freeShippingThresholdFitTool.validate({ ...base, margin_pct: -3 }).error === "MARGIN_PCT_INVALID (NUMBER 0..100)");
ok("margin over 100", freeShippingThresholdFitTool.validate({ ...base, margin_pct: 140 }).error === "MARGIN_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", freeShippingThresholdFitTool.validate(base).ok === true);
ok("strings coerced", freeShippingThresholdFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.orders_monthly === 4000);

// defaults
const defaults = freeShippingThresholdFitTool.validate({ orders_monthly: "1000", aov_usd: "50", current_ship_cost_usd: "6" }).value;
ok("default threshold 75", defaults.threshold_usd === 75);
ok("default lift 15", defaults.aov_lift_pct === 15);
ok("default take 30", defaults.take_rate_pct === 30);
ok("default margin 40", defaults.margin_pct === 40);

// base fixture: 4000 * 30% = 1200 hitting; subsidy 1200*7.5 = 9000;
// lift revenue 1200*60*15% = 10800; margin 40% -> 4320; net 4320-9000 = -4680 -> keep_flat_ship
const r = freeShippingThresholdFit(base);
ok("orders_hitting 1200", r.orders_hitting === 1200);
ok("subsidy_cost 9000", r.subsidy_cost === 9000);
ok("lift_revenue 10800", r.lift_revenue === 10800);
ok("lift_margin 4320", r.lift_margin === 4320);
ok("net -4680", r.net === -4680);
ok("base verdict keep_flat_ship", r.verdict === "keep_flat_ship");
ok("base money_note", r.money_note.includes("margin donation"));
ok("base headline mentions 9000", r.headline.includes("9000.00"));

// set_threshold fixture: strong margin, cheap ship
// 1200 hitting; ship 2.5 -> subsidy 3000; aov 60, lift 15% -> lift_revenue 10800;
// margin 60% -> lift_margin 6480; net 3480 -> set_threshold
const setCase = freeShippingThresholdFit({ orders_monthly: 4000, aov_usd: 60, current_ship_cost_usd: 2.5, threshold_usd: 75, aov_lift_pct: 15, take_rate_pct: 30, margin_pct: 60 });
ok("set orders_hitting 1200", setCase.orders_hitting === 1200);
ok("set subsidy_cost 3000", setCase.subsidy_cost === 3000);
ok("set lift_revenue 10800", setCase.lift_revenue === 10800);
ok("set lift_margin 6480", setCase.lift_margin === 6480);
ok("set net 3480", setCase.net === 3480);
ok("set verdict", setCase.verdict === "set_threshold");
ok("set money_note", setCase.money_note.includes("pays for itself"));
ok("set headline mentions 3480", setCase.headline.includes("3480.00"));
ok("set action", setCase.action.includes("set the free-shipping threshold"));

// breakeven fixture: subsidy 1000, lift_margin 960 -> net -40 -> free_shipping_over_x_test
// 1000 orders, 20% take -> 200 hitting; ship 5 -> subsidy 1000;
// aov 80, lift 10% -> lift_revenue 1600; margin 60% -> lift_margin 960; net -40
const testCase = freeShippingThresholdFit({ orders_monthly: 1000, aov_usd: 80, current_ship_cost_usd: 5, threshold_usd: 40, aov_lift_pct: 10, take_rate_pct: 20, margin_pct: 60 });
ok("test orders_hitting 200", testCase.orders_hitting === 200);
ok("test subsidy 1000", testCase.subsidy_cost === 1000);
ok("test lift_revenue 1600", testCase.lift_revenue === 1600);
ok("test lift_margin 960", testCase.lift_margin === 960);
ok("test net -40", testCase.net === -40);
ok("test verdict", testCase.verdict === "free_shipping_over_x_test");
ok("test money_note breakeven", testCase.money_note.includes("breakeven"));
ok("test headline band", testCase.headline.includes("breakeven band"));
ok("test action A/B", testCase.action.includes("A/B"));

// boundary behavior of thresholdVerdict helper
ok("boundary net == 5% subsidy -> set", thresholdVerdict(50, 1000) === "set_threshold");
ok("boundary net just under 5% -> test", thresholdVerdict(49.99, 1000) === "free_shipping_over_x_test");
ok("boundary net == -10% subsidy -> test", thresholdVerdict(-100, 1000) === "free_shipping_over_x_test");
ok("boundary net just under -10% -> keep", thresholdVerdict(-100.01, 1000) === "keep_flat_ship");
ok("boundary net 0 -> test", thresholdVerdict(0, 1000) === "free_shipping_over_x_test");

// zero lift guard: no lift revenue, net == -subsidy -> keep_flat_ship
const zeroLift = freeShippingThresholdFit({ ...base, aov_lift_pct: 0 });
ok("zero lift revenue 0", zeroLift.lift_revenue === 0);
ok("zero lift margin 0", zeroLift.lift_margin === 0);
ok("zero lift net -9000", zeroLift.net === -9000);
ok("zero lift keep_flat_ship", zeroLift.verdict === "keep_flat_ship");

// take rate sensitivity: subsidy scales with share of orders clearing threshold
const lowTake = freeShippingThresholdFit({ ...base, take_rate_pct: 10 });
ok("low take orders_hitting 400", lowTake.orders_hitting === 400);
ok("low take subsidy 3000", lowTake.subsidy_cost === 3000);
const highTake = freeShippingThresholdFit({ ...base, take_rate_pct: 90 });
ok("high take orders_hitting 3600", highTake.orders_hitting === 3600);
ok("high take subsidy 27000", highTake.subsidy_cost === 27000);
ok("subsidy grows with take rate", highTake.subsidy_cost > lowTake.subsidy_cost);

// rounding: 3741 orders, 17% take -> 635.97 -> Math.round = 636 hitting; ship 3.33 -> r2 = 2117.88
// aov 23.45, lift 12.5% -> r2(636*23.45*0.125) = r2(1864.275) = 1864.28; margin 33.5% -> r2(624.5348) = 624.53
// net r2(624.53 - 2117.88) = -1493.35
const rounding = freeShippingThresholdFit({ orders_monthly: 3741, aov_usd: 23.45, current_ship_cost_usd: 3.33, threshold_usd: 30, aov_lift_pct: 12.5, take_rate_pct: 17, margin_pct: 33.5 });
ok("rounding orders_hitting 636", rounding.orders_hitting === 636);
ok("rounding subsidy 2117.88", rounding.subsidy_cost === 2117.88);
ok("rounding lift_revenue 1864.28", rounding.lift_revenue === 1864.28);
ok("rounding lift_margin 624.53", rounding.lift_margin === 624.53);
ok("rounding net -1493.35", rounding.net === -1493.35);

// determinism: same input twice -> identical output
const again = freeShippingThresholdFit({ orders_monthly: 4000, aov_usd: 60, current_ship_cost_usd: 2.5, threshold_usd: 75, aov_lift_pct: 15, take_rate_pct: 30, margin_pct: 60 });
ok("deterministic net", again.net === setCase.net);
ok("deterministic verdict", again.verdict === setCase.verdict);
ok("deterministic headline", again.headline === setCase.headline);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(freeShippingThresholdFitTool.outputSchema.properties);
ok("outputSchema fields all in outputExample", schemaKeys.every((k) => k in freeShippingThresholdFitTool.outputExample));
ok("outputExample keys match schema exactly", schemaKeys.length === Object.keys(freeShippingThresholdFitTool.outputExample).length);
ok("outputExample numbers are numbers", ["orders_hitting", "subsidy_cost", "lift_revenue", "lift_margin", "net"].every((k) => typeof freeShippingThresholdFitTool.outputExample[k] === "number"));
const exampleRun = await freeShippingThresholdFitTool.run(freeShippingThresholdFitTool.validate(freeShippingThresholdFitTool.exampleQuery).value);
ok("example run matches outputExample exactly", schemaKeys.every((k) => exampleRun[k] === freeShippingThresholdFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("run money_note non-trivial", typeof exampleRun.money_note === "string" && exampleRun.money_note.length > 20);
ok("run action non-trivial", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("example net is 2dp", Number.isInteger(exampleRun.net * 100));

// exampleQuery math sanity: 1200 hitting; subsidy 3000; lift_revenue 10800;
// margin 60% -> 6480; net 3480 -> set_threshold
ok("example orders_hitting 1200", exampleRun.orders_hitting === 1200);
ok("example subsidy 3000", exampleRun.subsidy_cost === 3000);
ok("example lift_revenue 10800", exampleRun.lift_revenue === 10800);
ok("example lift_margin 6480", exampleRun.lift_margin === 6480);
ok("example net 3480", exampleRun.net === 3480);
ok("example verdict set_threshold", exampleRun.verdict === "set_threshold");

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
