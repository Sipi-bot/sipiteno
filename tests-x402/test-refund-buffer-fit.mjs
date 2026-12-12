// Tests for x402-refund-buffer-fit (tool #275). Hand-computed expectations.
import assert from "node:assert";
import { refundBufferFitTool } from "../api/_lib/x402tools/x402-refund-buffer-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await refundBufferFitTool.run(refundBufferFitTool.validate(q).value)).result;

// 1-9: validation
ok(refundBufferFitTool.validate({}).error === "escrow_commit_usd_required", "missing commit rejected");
ok(refundBufferFitTool.validate({ escrow_commit_usd: "abc" }).error === "escrow_commit_usd_not_a_number", "non-numeric commit rejected");
ok(refundBufferFitTool.validate({ escrow_commit_usd: 0 }).error === "escrow_commit_usd_must_be_positive", "zero commit rejected");
ok(refundBufferFitTool.validate({ escrow_commit_usd: 10001 }).error === "escrow_commit_usd_too_high_max_10000", "commit high range");
ok(refundBufferFitTool.validate({ escrow_commit_usd: 0.4 }).error === "sessions_per_day_required", "missing sessions rejected");
ok(refundBufferFitTool.validate({ escrow_commit_usd: 0.4, sessions_per_day: 0 }).error === "sessions_per_day_out_of_range_1_to_100", "sessions low range");
ok(refundBufferFitTool.validate({ escrow_commit_usd: 0.4, sessions_per_day: 101 }).error === "sessions_per_day_out_of_range_1_to_100", "sessions high range");
ok(refundBufferFitTool.validate({ escrow_commit_usd: 0.4, sessions_per_day: 4, settle_interval_days: 0 }).error === "settle_interval_days_out_of_range_1_to_30", "interval low range");
ok(refundBufferFitTool.validate({ escrow_commit_usd: "0.4", sessions_per_day: "4" }).ok === true && refundBufferFitTool.validate({ escrow_commit_usd: "0.4", sessions_per_day: "4" }).value.settle_interval_days === 7, "string coercion + default interval 7");

// 10-13: verdict branches (exposure = commit x sessions x interval)
let r = await run({ escrow_commit_usd: 0.4, sessions_per_day: 2 });
ok(r.verdict === "buffer_small_wins" && r.pending_refund_exposure_usd === 5.6, "0.4x2x7=5.6 -> buffer_small_wins");
r = await run({ escrow_commit_usd: 0.4, sessions_per_day: 4 });
ok(r.verdict === "buffer_tiered_wins" && r.pending_refund_exposure_usd === 11.2 && r.suggested_float_usd === 1.6, "0.4x4x7=11.2 -> tiered, float 1.6");
r = await run({ escrow_commit_usd: 20, sessions_per_day: 2 });
ok(r.verdict === "buffer_escrowed_wins" && r.pending_refund_exposure_usd === 280 && r.refund_window_days === 7, "20x2x7=280 -> escrowed, window 7");
r = await run({ escrow_commit_usd: 0.4, sessions_per_day: 4, settle_interval_days: 3 });
ok(r.pending_refund_exposure_usd === 4.8, "interval override 3 -> 4.8");

// 14-17: field hygiene
r = await run({ escrow_commit_usd: 0.4, sessions_per_day: 4 });
ok(r.suggested_float_usd === 1.6 && r.refund_window_days === 0, "tiered: float set, window 0");
ok(r.daily_refund_rate_usd === 1.6, "daily refund rate 1.6");
ok(r.headline.length > 40 && r.action.length > 40, "headline + action non-trivial");
r = await run({ escrow_commit_usd: 20, sessions_per_day: 2 });
ok(r.suggested_float_usd === 0 && r.refund_window_days === 7, "escrowed branch: float 0, window = interval");

// 18-19: honesty + context
ok(r.spec_note.includes("x402.org/x402-batch-settlement"), "spec source cited");
ok(r.context_note.includes("x402-settle-schedule-fit") && r.context_note.includes("x402-escrow-session-fit"), "funnel context present");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
