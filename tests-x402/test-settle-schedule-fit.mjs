// Tests for x402-settle-schedule-fit (tool #274). Hand-computed expectations.
import assert from "node:assert";
import { settleScheduleFitTool } from "../api/_lib/x402tools/x402-settle-schedule-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await settleScheduleFitTool.run(settleScheduleFitTool.validate(q).value)).result;

// 1-11: validation
ok(settleScheduleFitTool.validate({}).error === "avg_price_per_call_usd_required", "missing price rejected");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: "abc" }).error === "avg_price_per_call_usd_not_a_number", "non-numeric price rejected");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0 }).error === "avg_price_per_call_usd_must_be_positive", "zero price rejected");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0.004 }).error === "calls_per_day_required", "missing calls rejected");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0.004, calls_per_day: 0 }).error === "calls_per_day_out_of_range_1_to_10000000", "calls low range");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0.004, calls_per_day: 10000001 }).error === "calls_per_day_out_of_range_1_to_10000000", "calls high range");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0.004, calls_per_day: 800, gas_cost_per_settle_usd: -1 }).error === "gas_cost_per_settle_usd_out_of_range_0_to_100", "gas low range");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0.004, calls_per_day: 800, gas_cost_per_settle_usd: 101 }).error === "gas_cost_per_settle_usd_out_of_range_0_to_100", "gas high range");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0.004, calls_per_day: 800, capital_cost_pct_annual: -1 }).error === "capital_cost_pct_annual_out_of_range_0_to_50", "rate low range");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: 0.004, calls_per_day: 800, capital_cost_pct_annual: 51 }).error === "capital_cost_pct_annual_out_of_range_0_to_50", "rate high range");
ok(settleScheduleFitTool.validate({ avg_price_per_call_usd: "0.004", calls_per_day: "800" }).ok === true && settleScheduleFitTool.validate({ avg_price_per_call_usd: "0.004", calls_per_day: "800" }).value.gas_cost_per_settle_usd === 0.1 && settleScheduleFitTool.validate({ avg_price_per_call_usd: "0.004", calls_per_day: "800" }).value.capital_cost_pct_annual === 8, "string coercion + defaults 0.10 / 8");

// 12-14: verdict branches (dStar = sqrt(2*0.1*365/(vol*0.08)))
let r = await run({ avg_price_per_call_usd: 0.004, calls_per_day: 800 });
ok(r.verdict === "settle_weekly_wins", "vol 3.20/day dStar~16.9 -> settle_weekly_wins");
r = await run({ avg_price_per_call_usd: 0.004, calls_per_day: 100000 });
ok(r.verdict === "settle_every_n_days_wins" && r.optimal_interval_days === 1.51, "vol 400/day dStar~1.51 -> every_n_days, N=2");
r = await run({ avg_price_per_call_usd: 0.5, calls_per_day: 100000 });
ok(r.verdict === "settle_daily_wins", "vol 50000/day dStar~0.135 -> settle_daily_wins");

// 15-17: math for 0.004 x 800
r = await run({ avg_price_per_call_usd: 0.004, calls_per_day: 800 });
ok(r2_check(r.daily_volume_usd, 3.2), "volume 3.20");
ok(r2_check(r.monthly_volume_usd, 96), "monthly 96.00");
ok(r.daily_saving_vs_daily_closes_usd > 0, "weekly schedule saves vs daily closes");

// 18-19: honesty + context
ok(r.spec_note.includes("x402.org/x402-batch-settlement"), "spec source cited");
ok(r.context_note.includes("x402-escrow-session-fit"), "funnel context present");

function r2_check(actual, expected) {
  return Math.abs(actual - expected) < 0.005;
}

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
