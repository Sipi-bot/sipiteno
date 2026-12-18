// tests-x402/test-payout-threshold-timing.mjs — offline checks for x402-payout-threshold-timing
import { payoutThresholdTiming, payoutThresholdTimingTool } from "../api/_lib/x402tools/x402-payout-threshold-timing.mjs";

const base = {
  paid_calls_per_day: 100,
  price_usdc: 0.002,
  payout_threshold_usdc: 10,
  payout_lag_days: 2,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", payoutThresholdTimingTool.slug === "x402-payout-threshold-timing");
ok("priceAtomic", payoutThresholdTimingTool.priceAtomic === 2000);
ok("priceLabel", payoutThresholdTimingTool.priceLabel === "0.002");
ok("description length <= 450", payoutThresholdTimingTool.description.length <= 450);
ok("description has slug", payoutThresholdTimingTool.description.includes("x402-payout-threshold-timing"));
ok("required single", payoutThresholdTimingTool.required.length === 1 && payoutThresholdTimingTool.required[0] === "paid_calls_per_day");
ok("exampleQuery all strings", Object.values(payoutThresholdTimingTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing calls", payoutThresholdTimingTool.validate({}).error === "PAID_CALLS_PER_DAY_REQUIRED");
ok("blank calls", payoutThresholdTimingTool.validate({ paid_calls_per_day: " " }).error === "PAID_CALLS_PER_DAY_REQUIRED");
ok("calls zero", payoutThresholdTimingTool.validate({ ...base, paid_calls_per_day: 0 }).error === "PAID_CALLS_PER_DAY_INVALID (>= 1)");
ok("calls non-integer", payoutThresholdTimingTool.validate({ ...base, paid_calls_per_day: 2.5 }).error === "PAID_CALLS_PER_DAY_INVALID (INTEGER)");
ok("price negative", payoutThresholdTimingTool.validate({ ...base, price_usdc: -1 }).error === "PRICE_USDC_INVALID (>= 0.000001)");
ok("threshold negative", payoutThresholdTimingTool.validate({ ...base, payout_threshold_usdc: -5 }).error === "PAYOUT_THRESHOLD_USDC_INVALID (>= 0)");
ok("lag negative", payoutThresholdTimingTool.validate({ ...base, payout_lag_days: -1 }).error === "PAYOUT_LAG_DAYS_INVALID (>= 0)");
ok("lag non-integer", payoutThresholdTimingTool.validate({ ...base, payout_lag_days: 1.5 }).error === "PAYOUT_LAG_DAYS_INVALID (INTEGER)");
ok("valid passes", payoutThresholdTimingTool.validate(base).ok === true);
ok("strings coerced", payoutThresholdTimingTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.paid_calls_per_day === 100);

// defaults: only calls given -> price 0.002, threshold 10, lag 2; daily 0.1 -> 100 days + 2
const defaults = payoutThresholdTimingTool.validate({ paid_calls_per_day: "50" }).value;
ok("default price 0.002", defaults.price_usdc === 0.002);
ok("default threshold 10", defaults.payout_threshold_usdc === 10);
ok("default lag 2", defaults.payout_lag_days === 2);

// hand fixture: 100 calls x 0.002 = 0.2/day; 10/0.2 = 50 days; +2 lag = 52; transit 0.4
const r = payoutThresholdTiming(base);
ok("daily 0.2", r.daily_revenue_usdc === 0.2);
ok("days_to_threshold 50", r.days_to_threshold === 50);
ok("calendar_to_cash 52", r.calendar_days_to_cash === 52);
ok("in_transit 0.4", r.in_transit_usdc === 0.4);
ok("annual 73", r.annual_revenue_usdc === 73);
ok("transit share 0.5", r.annual_in_transit_share_pct === 0.5);
ok("fixture verdict slow_drip", r.verdict === "slow_drip");
ok("headline mentions day 52", r.headline.includes("day 52"));

// fine branch: 5000 calls x 0.002 = 10/day -> 1 day threshold, +2 lag = 3
const fine = payoutThresholdTiming({ ...base, paid_calls_per_day: 5000 });
ok("fine calendar 3", fine.calendar_days_to_cash === 3);
ok("fine verdict cash_flow_fine", fine.verdict === "cash_flow_fine");
ok("fine transit 20", fine.in_transit_usdc === 20);

// starved branch: 50 calls x 0.002 = 0.1/day -> 100 days, +2 = 102
const starved = payoutThresholdTiming({ ...base, paid_calls_per_day: 50 });
ok("starved calendar 102", starved.calendar_days_to_cash === 102);
ok("starved verdict cash_starved", starved.verdict === "cash_starved");

// boundaries: calendar exactly 60 -> slow_drip; 61 -> cash_starved; 14 -> slow_drip; 13 -> cash_flow_fine
const b60 = payoutThresholdTiming({ paid_calls_per_day: 500, price_usdc: 0.002, payout_threshold_usdc: 58, payout_lag_days: 2 });
ok("boundary 60 slow_drip", b60.calendar_days_to_cash === 60 && b60.verdict === "slow_drip");
const b61 = payoutThresholdTiming({ paid_calls_per_day: 500, price_usdc: 0.002, payout_threshold_usdc: 59, payout_lag_days: 2 });
ok("boundary 61 cash_starved", b61.calendar_days_to_cash === 61 && b61.verdict === "cash_starved");
const b14 = payoutThresholdTiming({ paid_calls_per_day: 500, price_usdc: 0.002, payout_threshold_usdc: 12, payout_lag_days: 2 });
ok("boundary 14 slow_drip", b14.calendar_days_to_cash === 14 && b14.verdict === "slow_drip");
const b13 = payoutThresholdTiming({ paid_calls_per_day: 500, price_usdc: 0.002, payout_threshold_usdc: 11, payout_lag_days: 2 });
ok("boundary 13 cash_flow_fine", b13.calendar_days_to_cash === 13 && b13.verdict === "cash_flow_fine");

// zero threshold: no lock, instant cash
const noThresh = payoutThresholdTiming({ ...base, payout_threshold_usdc: 0 });
ok("no-threshold days 0", noThresh.days_to_threshold === 0);
ok("no-threshold calendar = lag", noThresh.calendar_days_to_cash === 2);
ok("no-threshold verdict cash_flow_fine", noThresh.verdict === "cash_flow_fine");

// validate+run wiring
ok("validate->run shape", typeof payoutThresholdTimingTool.run(defaults).verdict === "string");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
