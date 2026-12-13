// tests-x402/test-price-increase-fit.mjs — offline checks for x402-price-increase-fit
import { priceIncreaseFit, priceIncreaseVerdict, priceIncreaseFitTool } from "../api/_lib/x402tools/x402-price-increase-fit.mjs";

const base = {
  customers: 500,
  current_price_usd: 29,
  increase_pct: 20,
  churn_uplift_pct: 4,
  downgrade_pct: 6,
  new_signup_elasticity_pct: 8,
  grandfathering_months: 3,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", priceIncreaseFitTool.slug === "x402-price-increase-fit");
ok("path", priceIncreaseFitTool.path === "/api/x402/x402-price-increase-fit");
ok("priceAtomic", priceIncreaseFitTool.priceAtomic === 2000);
ok("priceLabel", priceIncreaseFitTool.priceLabel === "0.002");
ok("description length <= 500", priceIncreaseFitTool.description.length <= 500);
ok("description has slug", priceIncreaseFitTool.description.includes("x402-price-increase-fit"));
ok("serviceName", priceIncreaseFitTool.serviceName === "Sipiteno Price Increase Fit");
ok("tags include agent-tools", Array.isArray(priceIncreaseFitTool.tags) && priceIncreaseFitTool.tags.includes("agent-tools"));
ok("required triple", priceIncreaseFitTool.required.length === 3 && priceIncreaseFitTool.required.includes("customers") && priceIncreaseFitTool.required.includes("current_price_usd") && priceIncreaseFitTool.required.includes("increase_pct"));
ok("exampleQuery all strings", Object.values(priceIncreaseFitTool.exampleQuery).every((x) => typeof x === "string"));
ok("params cover all 7 inputs", ["customers", "current_price_usd", "increase_pct", "churn_uplift_pct", "downgrade_pct", "new_signup_elasticity_pct", "grandfathering_months"].every((k) => k in priceIncreaseFitTool.params));

// validate errors
ok("missing customers", priceIncreaseFitTool.validate({}).error === "CUSTOMERS_REQUIRED");
ok("blank customers", priceIncreaseFitTool.validate({ customers: " " }).error === "CUSTOMERS_REQUIRED");
ok("customers zero", priceIncreaseFitTool.validate({ ...base, customers: 0 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers negative", priceIncreaseFitTool.validate({ ...base, customers: -10 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("customers non-integer", priceIncreaseFitTool.validate({ ...base, customers: 10.5 }).error === "CUSTOMERS_INVALID (INTEGER >= 1)");
ok("missing price", priceIncreaseFitTool.validate({ customers: 500 }).error === "CURRENT_PRICE_USD_REQUIRED");
ok("blank price", priceIncreaseFitTool.validate({ customers: 500, current_price_usd: "" }).error === "CURRENT_PRICE_USD_REQUIRED");
ok("price zero", priceIncreaseFitTool.validate({ ...base, current_price_usd: 0 }).error === "CURRENT_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("price negative", priceIncreaseFitTool.validate({ ...base, current_price_usd: -29 }).error === "CURRENT_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("missing increase", priceIncreaseFitTool.validate({ customers: 500, current_price_usd: 29 }).error === "INCREASE_PCT_REQUIRED");
ok("increase negative", priceIncreaseFitTool.validate({ ...base, increase_pct: -5 }).error === "INCREASE_PCT_INVALID (NUMBER 0..1000)");
ok("increase over cap", priceIncreaseFitTool.validate({ ...base, increase_pct: 1500 }).error === "INCREASE_PCT_INVALID (NUMBER 0..1000)");
ok("churn negative", priceIncreaseFitTool.validate({ ...base, churn_uplift_pct: -1 }).error === "CHURN_UPLIFT_PCT_INVALID (NUMBER 0..100)");
ok("churn over 100", priceIncreaseFitTool.validate({ ...base, churn_uplift_pct: 120 }).error === "CHURN_UPLIFT_PCT_INVALID (NUMBER 0..100)");
ok("downgrade over 100", priceIncreaseFitTool.validate({ ...base, downgrade_pct: 101 }).error === "DOWNGRADE_PCT_INVALID (NUMBER 0..100)");
ok("elasticity negative", priceIncreaseFitTool.validate({ ...base, new_signup_elasticity_pct: -2 }).error === "NEW_SIGNUP_ELASTICITY_PCT_INVALID (NUMBER 0..100)");
ok("grandfathering negative", priceIncreaseFitTool.validate({ ...base, grandfathering_months: -1 }).error === "GRANDFATHERING_MONTHS_INVALID (INTEGER >= 0)");
ok("grandfathering non-integer", priceIncreaseFitTool.validate({ ...base, grandfathering_months: 2.5 }).error === "GRANDFATHERING_MONTHS_INVALID (INTEGER >= 0)");
ok("valid passes", priceIncreaseFitTool.validate(base).ok === true);
ok("strings coerced", priceIncreaseFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.customers === 500);

// defaults
const defaults = priceIncreaseFitTool.validate({ customers: "200", current_price_usd: "19", increase_pct: "10" }).value;
ok("default churn 2", defaults.churn_uplift_pct === 2);
ok("default downgrade 3", defaults.downgrade_pct === 3);
ok("default elasticity 5", defaults.new_signup_elasticity_pct === 5);
ok("default grandfathering 3", defaults.grandfathering_months === 3);

// hand fixture: 500 * 29 = 14500 pre; new price 34.80; churn 20, retained 480,
// downgraded 28.8, full payers 451.2; post = 451.2*34.8 + 28.8*29 = 16536.96;
// gain 451.2*5.8 = 2616.96; loss 20*29 + 28.8*5.8 = 747.04; inflow 14500/12,
// drop 0.2*0.08 = 0.016 -> signup delta +218.47 (drag -218.47);
// net 2088.39; payback 747.04/2088.39 = 0.36 -> raise_now
const r = priceIncreaseFit(base);
ok("pre_mrr 14500", r.pre_mrr === 14500);
ok("new_price 34.8", r.new_price_usd === 34.8);
ok("churned 20", r.churned_customers === 20);
ok("retained 480", r.retained_customers === 480);
ok("downgraded 28.8", r.downgraded_customers === 28.8);
ok("post_mrr 16536.96", r.post_mrr === 16536.96);
ok("gain 2616.96", r.gain_from_raise === 2616.96);
ok("loss 747.04", r.churn_downgrade_loss === 747.04);
ok("drag -218.47", r.new_signup_drag === -218.47);
ok("grandfathered 218.47", r.grandfathered_monthly_delta === 218.47);
ok("net 2088.39", r.net_monthly_delta === 2088.39);
ok("payback 0.36", r.payback_months === 0.36);
ok("fixture verdict raise_now", r.verdict === "raise_now");
ok("headline mentions 16536.96", r.headline.includes("16536.96"));
ok("headline mentions payback 0.36", r.headline.includes("0.36"));
ok("money_note churn uplift", r.money_note.includes("churn uplift"));
ok("action mentions churn_uplift_pct", r.action.includes("churn_uplift_pct"));

// clean raise: no churn, no downgrades, no elasticity -> pure upside
const clean = priceIncreaseFit({ customers: 100, current_price_usd: 10, increase_pct: 50, churn_uplift_pct: 0, downgrade_pct: 0, new_signup_elasticity_pct: 0, grandfathering_months: 3 });
ok("clean post_mrr 1500", clean.post_mrr === 1500);
ok("clean loss 0", clean.churn_downgrade_loss === 0);
ok("clean drag -41.67", clean.new_signup_drag === -41.67);
ok("clean net 541.67", clean.net_monthly_delta === 541.67);
ok("clean payback 0", clean.payback_months === 0);
ok("clean raise_now", clean.verdict === "raise_now");

// hold_price: brutal churn uplift + downgrades + full elasticity drag
// gain 28*1 = 28; loss 60*10 + 12*1 = 612; drag 0.83; net -584.83; gf -0.83
const hold = priceIncreaseFit({ customers: 100, current_price_usd: 10, increase_pct: 10, churn_uplift_pct: 60, downgrade_pct: 30, new_signup_elasticity_pct: 100, grandfathering_months: 3 });
ok("hold loss 612", hold.churn_downgrade_loss === 612);
ok("hold net -584.83", hold.net_monthly_delta === -584.83);
ok("hold grandfathered -0.83", hold.grandfathered_monthly_delta === -0.83);
ok("hold payback sentinel 999", hold.payback_months === 999);
ok("hold verdict", hold.verdict === "hold_price");
ok("hold money_note hold", hold.money_note.includes("hold the current price"));

// segment_raise via grandfathering: blanket net -2633.33 but window +166.67
const segGf = priceIncreaseFit({ customers: 1000, current_price_usd: 10, increase_pct: 20, churn_uplift_pct: 40, downgrade_pct: 0, new_signup_elasticity_pct: 0, grandfathering_months: 3 });
ok("segGf net -2633.33", segGf.net_monthly_delta === -2633.33);
ok("segGf grandfathered 166.67", segGf.grandfathered_monthly_delta === 166.67);
ok("segGf verdict segment_raise", segGf.verdict === "segment_raise");
ok("segGf money_note grandfathering", segGf.money_note.includes("grandfathering"));

// segment_raise via slow payback: net positive but payback >= 3
// gain 4.75, loss 5, net 0.17, payback 5/0.17 = 29.41
const segSlow = priceIncreaseFit({ customers: 10, current_price_usd: 10, increase_pct: 5, churn_uplift_pct: 5, downgrade_pct: 0, new_signup_elasticity_pct: 0, grandfathering_months: 3 });
ok("segSlow net 0.17", segSlow.net_monthly_delta === 0.17);
ok("segSlow payback 29.41", segSlow.payback_months === 29.41);
ok("segSlow verdict segment_raise", segSlow.verdict === "segment_raise");
ok("segSlow money_note segment", segSlow.money_note.includes("stage it by segment"));

// grandfathering_months 0 removes the window: same bad raise -> hold_price
const gfZero = priceIncreaseFit({ customers: 1000, current_price_usd: 10, increase_pct: 20, churn_uplift_pct: 40, downgrade_pct: 0, new_signup_elasticity_pct: 0, grandfathering_months: 0 });
ok("gfZero grandfathered 0", gfZero.grandfathered_monthly_delta === 0);
ok("gfZero verdict hold_price", gfZero.verdict === "hold_price");

// verdict helper boundaries
ok("boundary net>0 payback<3 -> raise_now", priceIncreaseVerdict(100, 2.99, 0) === "raise_now");
ok("boundary payback exactly 3 -> segment_raise", priceIncreaseVerdict(100, 3, 0) === "segment_raise");
ok("boundary net>0 slow -> segment_raise", priceIncreaseVerdict(0.01, 999, 0) === "segment_raise");
ok("boundary net 0 gf>0 -> segment_raise", priceIncreaseVerdict(0, 999, 5) === "segment_raise");
ok("boundary net 0 gf 0 -> hold_price", priceIncreaseVerdict(0, 999, 0) === "hold_price");
ok("boundary net<0 gf>0 -> segment_raise", priceIncreaseVerdict(-5, 999, 10) === "segment_raise");
ok("boundary net<0 gf<0 -> hold_price", priceIncreaseVerdict(-5, 999, -1) === "hold_price");

// rounding fixture: 400 @ 9.99 raised 15% -> new 11.49, delta 1.50
// churn 10, retained 390, downgraded 19.5, full 370.5, post 4451.85
// gain 555.75, loss 129.15, inflow 333, drop 0.015 -> drag -44.21, net 470.81, payback 0.27
const rounding = priceIncreaseFit({ customers: 400, current_price_usd: 9.99, increase_pct: 15, churn_uplift_pct: 2.5, downgrade_pct: 5, new_signup_elasticity_pct: 10, grandfathering_months: 3 });
ok("rounding pre_mrr 3996", rounding.pre_mrr === 3996);
ok("rounding new_price 11.49", rounding.new_price_usd === 11.49);
ok("rounding churned 10", rounding.churned_customers === 10);
ok("rounding downgraded 19.5", rounding.downgraded_customers === 19.5);
ok("rounding post_mrr 4451.85", rounding.post_mrr === 4451.85);
ok("rounding gain 555.75", rounding.gain_from_raise === 555.75);
ok("rounding loss 129.15", rounding.churn_downgrade_loss === 129.15);
ok("rounding drag -44.21", rounding.new_signup_drag === -44.21);
ok("rounding net 470.81", rounding.net_monthly_delta === 470.81);
ok("rounding payback 0.27", rounding.payback_months === 0.27);

// outputExample matches schema + live run on exampleQuery, EXACTLY
const schemaKeys = Object.keys(priceIncreaseFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in priceIncreaseFitTool.outputExample));
ok("outputExample has no extra keys", Object.keys(priceIncreaseFitTool.outputExample).length === schemaKeys.length);
ok("outputExample numbers are numbers", ["pre_mrr", "post_mrr", "new_price_usd", "churned_customers", "retained_customers", "downgraded_customers", "gain_from_raise", "churn_downgrade_loss", "new_signup_drag", "net_monthly_delta", "grandfathered_monthly_delta", "payback_months"].every((k) => typeof priceIncreaseFitTool.outputExample[k] === "number"));
const exampleRun = await priceIncreaseFitTool.run(priceIncreaseFitTool.validate(priceIncreaseFitTool.exampleQuery).value);
ok("example run matches outputExample exactly", schemaKeys.every((k) => exampleRun[k] === priceIncreaseFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

// determinism: same input, same output (pure function)
const run2 = await priceIncreaseFitTool.run(priceIncreaseFitTool.validate(priceIncreaseFitTool.exampleQuery).value);
ok("deterministic run", JSON.stringify(run2) === JSON.stringify(exampleRun));
ok("deterministic direct call", JSON.stringify(priceIncreaseFit(base)) === JSON.stringify(r));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
