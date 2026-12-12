// Tests for x402-batch-settle-fit (tool #272). Hand-computed expectations.
import assert from "node:assert";
import { batchSettleFitTool } from "../api/_lib/x402tools/x402-batch-settle-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await batchSettleFitTool.run(batchSettleFitTool.validate(q).value)).result;

// 1-6: validation
ok(batchSettleFitTool.validate({}).error === "price_per_call_usd_required", "missing price rejected");
ok(batchSettleFitTool.validate({ price_per_call_usd: "abc" }).error === "price_per_call_usd_not_a_number", "non-numeric rejected");
ok(batchSettleFitTool.validate({ price_per_call_usd: 0 }).error === "price_per_call_usd_must_be_positive", "zero rejected");
ok(batchSettleFitTool.validate({ price_per_call_usd: 0.004, calls_per_day: 0 }).error === "calls_per_day_out_of_range_1_to_1000000", "calls range");
ok(batchSettleFitTool.validate({ price_per_call_usd: 0.004, batch_settlements_per_day: 0 }).error === "batch_settlements_per_day_out_of_range_1_to_1000", "settles range");
ok(batchSettleFitTool.validate({ price_per_call_usd: "0.004" }).ok === true && batchSettleFitTool.validate({ price_per_call_usd: "0.004" }).value.calls_per_day === 200, "default calls 200");

// 7-10: micro + volume -> batch_wins, compression math (800 calls / 1 settle/day)
let r = await run({ price_per_call_usd: 0.004, calls_per_day: 800 });
ok(r.verdict === "batch_wins", "0.004 @ 800/day -> batch_wins");
ok(r.monthly_volume_usd === 96, "volume 96/mo");
ok(r.onchain_tx_per_month_with_batch === 30, "30 tx/mo with 1 settle/day");
ok(r.onchain_tx_saved_per_month === 23970, "24000-30 = 23970 saved");

// 11: compression ratio
ok(r.compression_ratio_x === 800, "800x compression");

// 12-13: micro price low volume -> upto_instead
r = await run({ price_per_call_usd: 0.004, calls_per_day: 50 });
ok(r.verdict === "upto_instead", "0.004 @ 50/day -> upto_instead");

// 14-15: high price -> direct_instead
r = await run({ price_per_call_usd: 1, calls_per_day: 20 });
ok(r.verdict === "direct_instead", "1.00 -> direct_instead");

// 16-17: mid band branches
r = await run({ price_per_call_usd: 0.2, calls_per_day: 600 });
ok(r.verdict === "batch_wins", "0.20 @ 600/day -> batch_wins");
r = await run({ price_per_call_usd: 0.2, calls_per_day: 100 });
ok(r.verdict === "upto_instead", "0.20 @ 100/day -> upto_instead");

// 18-19: scheme honesty + news context
ok(r.scheme_map_note.includes("clearing"), "scheme map mentions clearing contrast");
ok(r.news_context.source.includes("x402.org/x402-batch-settlement"), "news source cited");

// 20: multiple settlements/day math
r = await run({ price_per_call_usd: 0.004, calls_per_day: 800, batch_settlements_per_day: 4 });
ok(r.onchain_tx_per_month_with_batch === 120 && r.onchain_tx_saved_per_month === 23880, "4 settles/day: 120 tx/mo, 23880 saved");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
