// Tests for x402-escrow-session-fit (tool #273). Hand-computed expectations.
import assert from "node:assert";
import { escrowSessionFitTool } from "../api/_lib/x402tools/x402-escrow-session-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await escrowSessionFitTool.run(escrowSessionFitTool.validate(q).value)).result;

// 1-9: validation
ok(escrowSessionFitTool.validate({}).error === "price_per_call_usd_required", "missing price rejected");
ok(escrowSessionFitTool.validate({ price_per_call_usd: "abc" }).error === "price_per_call_usd_not_a_number", "non-numeric price rejected");
ok(escrowSessionFitTool.validate({ price_per_call_usd: 0 }).error === "price_per_call_usd_must_be_positive", "zero price rejected");
ok(escrowSessionFitTool.validate({ price_per_call_usd: 0.004 }).error === "calls_per_session_required", "missing calls rejected");
ok(escrowSessionFitTool.validate({ price_per_call_usd: 0.004, calls_per_session: 0 }).error === "calls_per_session_out_of_range_1_to_100000", "calls low range");
ok(escrowSessionFitTool.validate({ price_per_call_usd: 0.004, calls_per_session: 100001 }).error === "calls_per_session_out_of_range_1_to_100000", "calls high range");
ok(escrowSessionFitTool.validate({ price_per_call_usd: 0.004, calls_per_session: 100, sessions_per_day: 0 }).error === "sessions_per_day_out_of_range_1_to_100", "sessions low range");
ok(escrowSessionFitTool.validate({ price_per_call_usd: 0.004, calls_per_session: 100, sessions_per_day: 101 }).error === "sessions_per_day_out_of_range_1_to_100", "sessions high range");
ok(escrowSessionFitTool.validate({ price_per_call_usd: "0.004", calls_per_session: "100" }).ok === true && escrowSessionFitTool.validate({ price_per_call_usd: "0.004", calls_per_session: "100" }).value.sessions_per_day === 4, "string coercion + default sessions 4");

// 10-12: verdict branches
let r = await run({ price_per_call_usd: 0.004, calls_per_session: 30 });
ok(r.verdict === "single_session_wins", "30 calls -> single_session_wins");
const tiered = await run({ price_per_call_usd: 0.004, calls_per_session: 100 });
ok(tiered.verdict === "tiered_sessions_wins", "100 calls -> tiered_sessions_wins");
r = await run({ price_per_call_usd: 0.004, calls_per_session: 5000 });
ok(r.verdict === "live_topup_wins", "5000 calls -> live_topup_wins");

// 13-15: math for 0.004 x 100 calls x 4 sessions/day
ok(r2_check(tiered.escrow_commit_usd, 0.4), "commit 0.40");
ok(r2_check(tiered.monthly_volume_usd, 48), "monthly 48.00");
ok(r2_check(tiered.max_locked_funds_usd, 1.6), "max locked 1.60");

// 16-17: math for 0.004 x 5000 x 2 sessions/day
r = await run({ price_per_call_usd: 0.004, calls_per_session: 5000, sessions_per_day: 2 });
ok(r2_check(r.escrow_commit_usd, 20), "commit 20.00");
ok(r2_check(r.monthly_volume_usd, 1200), "monthly 1200.00");

// 18-19: honesty + context
ok(r.refund_note.includes("refund"), "refund exposure disclosed");
ok(r.spec_note.includes("x402.org/x402-batch-settlement"), "spec source cited");

function r2_check(actual, expected) {
  return Math.abs(actual - expected) < 0.005;
}

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
