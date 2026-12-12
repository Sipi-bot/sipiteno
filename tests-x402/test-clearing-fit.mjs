// Tests for x402-clearing-fit (tool #271). Hand-computed expectations.
import assert from "node:assert";
import { clearingFitTool } from "../api/_lib/x402tools/x402-clearing-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await clearingFitTool.run(clearingFitTool.validate(q).value)).result;

// 1-6: validation
ok(clearingFitTool.validate({}).error === "avg_price_usd_required", "missing price rejected");
ok(clearingFitTool.validate({ avg_price_usd: "abc" }).error === "avg_price_usd_not_a_number", "non-numeric price rejected");
ok(clearingFitTool.validate({ avg_price_usd: 0 }).error === "avg_price_usd_must_be_positive", "zero price rejected");
ok(clearingFitTool.validate({ avg_price_usd: 0.004, calls_per_day: 0 }).error === "calls_per_day_out_of_range_1_to_1000000", "calls range check");
ok(clearingFitTool.validate({ avg_price_usd: 0.004, settle_latency_s: -1 }).error === "settle_latency_s_out_of_range_0_to_3600", "latency range check");
ok(clearingFitTool.validate({ avg_price_usd: "0.004" }).ok === true && clearingFitTool.validate({ avg_price_usd: "0.004" }).value.calls_per_day === 200, "default calls 200/day");

// 7-9: micro + high volume -> clearing_wins, volume and latency math
let r = await run({ avg_price_usd: 0.004, calls_per_day: 800, settle_latency_s: 20 });
ok(r.verdict === "clearing_wins", "0.004 @ 800/day -> clearing_wins");
ok(r.monthly_volume_usd === 96, "monthly volume 0.004*800*30 = 96");
ok(r.worst_case_serial_settle_minutes_per_day === 267, "800*20s/60 = 267 min/day");

// 10-11: micro price but low volume -> upto_instead
r = await run({ avg_price_usd: 0.004, calls_per_day: 50 });
ok(r.verdict === "upto_instead", "0.004 @ 50/day -> upto_instead");
ok(r.monthly_volume_usd === 6, "monthly volume 6 at 50/day");

// 12-13: mid band -> batch_instead
r = await run({ avg_price_usd: 0.1, calls_per_day: 300 });
ok(r.verdict === "batch_instead", "0.10 -> batch_instead");
ok(r.monthly_volume_usd === 900, "monthly volume 900");

// 14-15: high price -> keep_direct
r = await run({ avg_price_usd: 1, calls_per_day: 20 });
ok(r.verdict === "keep_direct", "1.00 -> keep_direct");
ok(r.monthly_volume_usd === 600, "monthly volume 600");

// 16-17: news context honesty
ok(r.news_context.clearing_status.includes("12 Dec 2026"), "news context dated 12 Dec 2026");
ok(r.news_context.note.includes("verify the released SDK"), "release caveat present");

// 18: latency share sanity (20s -> 33.3% of a minute-capped second scale)
ok(r.latency_share_of_call_second > 0 && r.latency_share_of_call_second <= 100, "latency share bounded");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
