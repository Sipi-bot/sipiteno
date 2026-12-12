// Tests for x402-upto-fit (tool #270). Hand-computed expectations.
import assert from "node:assert";
import { uptoFitTool } from "../api/_lib/x402tools/x402-upto-fit.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

const run = async (q) => (await uptoFitTool.run(uptoFitTool.validate(q).value)).result;

// 1-6: validation
ok(uptoFitTool.validate({}).error === "price_max_usd_required", "missing max rejected");
ok(uptoFitTool.validate({ price_max_usd: "abc" }).error === "price_max_usd_not_a_number", "non-numeric max rejected");
ok(uptoFitTool.validate({ price_max_usd: 0 }).error === "price_max_usd_must_be_positive", "zero max rejected");
ok(uptoFitTool.validate({ price_max_usd: 0.1, expected_usd: 0.2 }).error === "expected_usd_cannot_exceed_price_max_usd", "expected above cap rejected");
ok(uptoFitTool.validate({ price_max_usd: 0.1, calls_per_month: 0 }).error === "calls_per_month_out_of_range_1_to_1000000", "calls range check");
ok(uptoFitTool.validate({ price_max_usd: "0.10" }).ok === true && uptoFitTool.validate({ price_max_usd: "0.10" }).value.expected_usd === 0.03, "default expected 30% of cap");

// 7-9: ratio 0.30 -> upto_wins, exposure and signature math
let r = await run({ price_max_usd: 0.1, expected_usd: 0.03, calls_per_month: 1000 });
ok(r.verdict === "upto_wins", "0.30 ratio -> upto_wins");
ok(r.worst_case_buyer_exposure_usd === 0.1 && r.monthly_worst_per_call_usd === 100 && r.signatures_saved_per_month === 999, "upto_wins math: exposure 0.10, monthly worst 100, 999 signatures saved");
ok(r.refund_tail_pct === 70, "refund tail 70%");

// 10-12: ratio 0.75 -> margin_thin
r = await run({ price_max_usd: 0.1, expected_usd: 0.075, calls_per_month: 100 });
ok(r.verdict === "margin_thin", "0.75 ratio -> margin_thin");
ok(r.refund_tail_pct === 25, "refund tail 25% at 0.75 ratio");
ok(r.signatures_saved_per_month === 99, "99 signatures saved at 100 calls");

// 13-14: ratio 0.95 -> keep_per_call
r = await run({ price_max_usd: 0.1, expected_usd: 0.095 });
ok(r.verdict === "keep_per_call", "0.95 ratio -> keep_per_call");
ok(r.refund_tail_pct === 5, "refund tail 5% at 0.95 ratio");

// 15: default calls 1000
r = await run({ price_max_usd: 0.05, expected_usd: 0.01 });
ok(r.calls_per_month === 1000 && r.signatures_saved_per_month === 999, "default calls 1000");

// 16-17: output contract
r = await run({ price_max_usd: 0.1, expected_usd: 0.03 });
ok(typeof r.headline === "string" && r.headline.length > 20 && typeof r.action === "string" && r.action.length > 20, "headline and action present");
ok(r.news_context.upto_status === "merged, awaiting SDK release" && typeof r.money_note === "string", "news context and money note present");

// 18: boundary rounding sanity - ratio exactly 0.6 -> margin_thin
r = await run({ price_max_usd: 0.1, expected_usd: 0.06 });
ok(r.verdict === "margin_thin", "ratio 0.60 boundary -> margin_thin");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
