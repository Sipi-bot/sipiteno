// tests-x402/test-annual-discount-fit.mjs — offline checks for x402-annual-discount-fit
import { annualDiscountFit, annualDiscountVerdict, annualDiscountFitTool } from "../api/_lib/x402tools/x402-annual-discount-fit.mjs";

const base = {
  monthly_price_usd: 49,
  active_subscribers: 800,
  target_annual_take_rate_pct: 25,
  churn_monthly_pct: 3,
  discount_offered_pct: 20,
  payment_fee_pct: 2.9,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", annualDiscountFitTool.slug === "x402-annual-discount-fit");
ok("path", annualDiscountFitTool.path === "/api/x402/x402-annual-discount-fit");
ok("priceAtomic", annualDiscountFitTool.priceAtomic === 2000);
ok("priceLabel", annualDiscountFitTool.priceLabel === "0.002");
ok("description length <= 500", annualDiscountFitTool.description.length <= 500);
ok("description has slug", annualDiscountFitTool.description.includes("x402-annual-discount-fit"));
ok("required pair", annualDiscountFitTool.required.length === 2 && annualDiscountFitTool.required.includes("monthly_price_usd") && annualDiscountFitTool.required.includes("active_subscribers"));
ok("exampleQuery all strings", Object.values(annualDiscountFitTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing monthly price", annualDiscountFitTool.validate({}).error === "MONTHLY_PRICE_USD_REQUIRED");
ok("blank monthly price", annualDiscountFitTool.validate({ monthly_price_usd: " " }).error === "MONTHLY_PRICE_USD_REQUIRED");
ok("monthly price zero", annualDiscountFitTool.validate({ ...base, monthly_price_usd: 0 }).error === "MONTHLY_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("monthly price negative", annualDiscountFitTool.validate({ ...base, monthly_price_usd: -49 }).error === "MONTHLY_PRICE_USD_INVALID (POSITIVE NUMBER)");
ok("missing subscribers", annualDiscountFitTool.validate({ monthly_price_usd: 49 }).error === "ACTIVE_SUBSCRIBERS_REQUIRED");
ok("subscribers zero", annualDiscountFitTool.validate({ ...base, active_subscribers: 0 }).error === "ACTIVE_SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("subscribers negative", annualDiscountFitTool.validate({ ...base, active_subscribers: -5 }).error === "ACTIVE_SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("subscribers non-integer", annualDiscountFitTool.validate({ ...base, active_subscribers: 800.5 }).error === "ACTIVE_SUBSCRIBERS_INVALID (INTEGER >= 1)");
ok("take rate over 100", annualDiscountFitTool.validate({ ...base, target_annual_take_rate_pct: 101 }).error === "TARGET_ANNUAL_TAKE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("take rate negative", annualDiscountFitTool.validate({ ...base, target_annual_take_rate_pct: -1 }).error === "TARGET_ANNUAL_TAKE_RATE_PCT_INVALID (NUMBER 0-100)");
ok("churn over 100", annualDiscountFitTool.validate({ ...base, churn_monthly_pct: 100 }).error === "CHURN_MONTHLY_PCT_INVALID (NUMBER 0-100)");
ok("churn negative", annualDiscountFitTool.validate({ ...base, churn_monthly_pct: -3 }).error === "CHURN_MONTHLY_PCT_INVALID (NUMBER 0-100)");
ok("discount over 100", annualDiscountFitTool.validate({ ...base, discount_offered_pct: 100 }).error === "DISCOUNT_OFFERED_PCT_INVALID (NUMBER 0-100)");
ok("discount negative", annualDiscountFitTool.validate({ ...base, discount_offered_pct: -20 }).error === "DISCOUNT_OFFERED_PCT_INVALID (NUMBER 0-100)");
ok("fee negative", annualDiscountFitTool.validate({ ...base, payment_fee_pct: -1 }).error === "PAYMENT_FEE_PCT_INVALID (NUMBER 0-100)");
ok("valid passes", annualDiscountFitTool.validate(base).ok === true);
ok("strings coerced", annualDiscountFitTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.active_subscribers === 800);

// defaults
const defaults = annualDiscountFitTool.validate({ monthly_price_usd: "29", active_subscribers: "100" }).value;
ok("default take rate 25", defaults.target_annual_take_rate_pct === 25);
ok("default churn 3", defaults.churn_monthly_pct === 3);
ok("default discount 20", defaults.discount_offered_pct === 20);
ok("default fee 2.9", defaults.payment_fee_pct === 2.9);

// hand fixture: 49/mo, 800 subs, 25% take -> 200 takers; f = 1 - 0.97^12 = 0.3061576;
// annual per sub r2(49*12*0.8) = 470.4; uplift r4(200*f) = 61.2315; churn saved r2(61.2315*470.4) = 28803.30;
// mrr cannibalized r2(200*49*0.2) = 1960; full-price annual r2(200*49*12) = 117600;
// net r2((94080 + 28803.30 - 117600) * 0.971) = 5130.08; breakeven r2(100*f/(1+f)) = 23.44 (discount_works)
const r = annualDiscountFit(base);
ok("annual_revenue_per_sub 470.4", r.annual_revenue_per_sub === 470.4);
ok("expected_uplift_subs 61.2315", r.expected_uplift_subs === 61.2315);
ok("churn_saved_value 28803.30", r.churn_saved_value === 28803.3);
ok("mrr_cannibalized 1960", r.mrr_cannibalized === 1960);
ok("net_annual 5130.08", r.net_annual === 5130.08);
ok("breakeven 23.44", r.breakeven_discount_pct === 23.44);
ok("fixture verdict discount_works", r.verdict === "discount_works");
ok("headline mentions 5130.08", r.headline.includes("5130.08"));
ok("headline mentions breakeven 23.44", r.headline.includes("23.44"));
ok("money_note lock-in", r.money_note.includes("12-month lock"));
ok("action says re-run", r.action.includes("re-run"));

// breakeven formula: (1 - be/100) * (1 + f) === 1 at three churn levels
for (const churn of [1, 3, 8]) {
  const f = 1 - Math.pow(1 - churn / 100, 12);
  const out = annualDiscountFit({ ...base, churn_monthly_pct: churn, payment_fee_pct: 0 });
  const beFrac = out.breakeven_discount_pct / 100;
  ok(`breakeven formula churn ${churn}`, Math.abs((1 - beFrac) * (1 + f) - 1) < 0.005);
}

// rounding: 41.37/mo, 333 subs, take 30, churn 2.5, discount 17, fee 2.5
const rounding = annualDiscountFit({ monthly_price_usd: 41.37, active_subscribers: 333, target_annual_take_rate_pct: 30, churn_monthly_pct: 2.5, discount_offered_pct: 17, payment_fee_pct: 2.5 });
ok("rounding annual_revenue_per_sub", rounding.annual_revenue_per_sub === 412.05);
ok("rounding expected_uplift_subs", rounding.expected_uplift_subs === 26.174);
ok("rounding churn_saved_value", rounding.churn_saved_value === 10785);
ok("rounding mrr_cannibalized", rounding.mrr_cannibalized === 702.59);
ok("rounding net_annual", rounding.net_annual === 2295.58);
ok("rounding breakeven", rounding.breakeven_discount_pct === 20.76);

// tighten branch: net negative at 25% but breakeven 23.44 is within 5 points of the offer
const tighten = annualDiscountFit({ ...base, discount_offered_pct: 25 });
ok("tighten net negative", tighten.net_annual === -2327.4);
ok("tighten verdict", tighten.verdict === "tighten_discount");
ok("tighten money_note", tighten.money_note.includes("five points"));
ok("tighten action", tighten.action.includes("breakeven"));

// skip branch: 35% discount is far past the 23.44 breakeven
const skip = annualDiscountFit({ ...base, discount_offered_pct: 35 });
ok("skip net negative", skip.net_annual === -17242.36);
ok("skip verdict", skip.verdict === "skip_annual");
ok("skip money_note", skip.money_note.includes("burns MRR"));

// churn guard: higher churn raises the breakeven and the net (lock-in worth more)
const churn8 = annualDiscountFit({ ...base, churn_monthly_pct: 8 });
ok("churn8 breakeven 38.74", churn8.breakeven_discount_pct === 38.74);
ok("churn8 uplift higher than churn3", churn8.expected_uplift_subs > r.expected_uplift_subs);
ok("churn8 net higher than churn3", churn8.net_annual > r.net_annual);
ok("churn8 verdict works", churn8.verdict === "discount_works");

// churn guard: zero churn means lock-in saves nothing -> annual can never beat full price
const churn0 = annualDiscountFit({ ...base, churn_monthly_pct: 0 });
ok("churn0 uplift 0", churn0.expected_uplift_subs === 0);
ok("churn0 churn_saved_value 0", churn0.churn_saved_value === 0);
ok("churn0 breakeven 0", churn0.breakeven_discount_pct === 0);
ok("churn0 net negative", churn0.net_annual < 0);
ok("churn0 verdict skip", churn0.verdict === "skip_annual");

// zero take rate: nobody takes the plan -> skip regardless of churn
const take0 = annualDiscountFit({ ...base, target_annual_take_rate_pct: 0 });
ok("take0 takers zero net", take0.net_annual === 0);
ok("take0 verdict skip", take0.verdict === "skip_annual");
ok("take0 mrr_cannibalized 0", take0.mrr_cannibalized === 0);

// fee scales net down but leaves breakeven untouched
const fee0 = annualDiscountFit({ ...base, payment_fee_pct: 0 });
ok("fee0 net equals gross edge", fee0.net_annual === 5283.3);
ok("fee0 breakeven same", fee0.breakeven_discount_pct === r.breakeven_discount_pct);

// verdict boundaries
ok("net 0 -> tighten", annualDiscountVerdict(0, 23.44, 20) === "tighten_discount");
ok("net>0 works", annualDiscountVerdict(1, 0, 50) === "discount_works");
ok("net<0 be just over offered-5 -> tighten", annualDiscountVerdict(-1, 15.01, 20) === "tighten_discount");
ok("net<0 be == offered-5 -> skip", annualDiscountVerdict(-1, 15, 20) === "skip_annual");
ok("net<0 be just under offered-5 -> skip", annualDiscountVerdict(-1, 14.99, 20) === "skip_annual");
ok("net<0 be far below -> skip", annualDiscountVerdict(-100, 5, 35) === "skip_annual");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(annualDiscountFitTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in annualDiscountFitTool.outputExample));
ok("outputExample numbers are numbers", ["annual_revenue_per_sub", "expected_uplift_subs", "churn_saved_value", "mrr_cannibalized", "net_annual", "breakeven_discount_pct"].every((k) => typeof annualDiscountFitTool.outputExample[k] === "number"));
const exampleRun = await annualDiscountFitTool.run(annualDiscountFitTool.validate(annualDiscountFitTool.exampleQuery).value);
ok("example run matches outputExample", ["annual_revenue_per_sub", "expected_uplift_subs", "churn_saved_value", "mrr_cannibalized", "net_annual", "breakeven_discount_pct", "verdict"].every((k) => exampleRun[k] === annualDiscountFitTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
