// Tests for x402-price-test-fit (news -> product lane, 20 Dec 2026 sweep j).
import { x402PriceTestFitTool } from "../api/_lib/x402tools/x402-price-test-fit.mjs";

let passed = 0;
let failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}

const P = x402PriceTestFitTool;
ok(P.slug === "x402-price-test-fit", "test: slug");
ok(P.path === "/api/x402/x402-price-test-fit", "test: path");
ok(P.priceAtomic === 2000, "test: price 0.002");
ok(P.description.startsWith("Use when "), "test: Use-when first");
ok(P.description.includes("x402-price-test-fit"), "test: slug in description");
ok(P.description.length <= 500, "test: description <= 500");
ok(P.description.endsWith("Deterministic math, no account, $0.002 on Base."), "test: price suffix");

const q = { price_a_usd: "0.002", price_b_usd: "0.004", calls_per_day: "15", baseline_conversion_pct: "80" };
const v = P.validate(q);
ok(v.ok, "test: valid query passes");
const r = P.run(v.value);
ok(r.price_a_usd === 0.002 && r.price_b_usd === 0.004, "test: pair echo");
ok(r.snapshot_tools === 634 && r.snapshot_date === "2026-12-20", "test: snapshot anchor");
ok(r.sample_per_arm === 123, "test: sample math (80%/20% drop, 15/day)");
ok(r.test_days === 17, "test: days math");
ok(Math.abs(r.revenue_at_stake_usd - 0.408) < 1e-9, "test: stake math");
ok(Math.abs(r.break_even_completion_pct - 40) < 1e-9, "test: break-even math (p1*a/b)");
ok(r.verdict === "test_viable", "test: viable verdict");
ok(Array.isArray(r.checks) && r.checks.length === 5, "test: 5 checks");
ok(r.checks[3].pass === true, "test: stake under cap in example");
for (const f of ["money_note", "action", "headline", "formula_note"]) {
  ok(typeof r[f] === "string" && r[f].length > 5, `test: output field ${f}`);
}
ok(/80% power/.test(r.formula_note), "test: power cited");
ok(/634 tools/.test(r.formula_note), "test: data anchor cited");

// break-even consistency: price ratio 2x => break-even completion is half of baseline
ok(Math.abs(r.break_even_completion_pct - 40) < 1e-9 && r.baseline_conversion_pct === 80, "test: break-even = baseline/ratio");

// low volume -> not worth testing
const v2 = P.validate({ ...q, calls_per_day: "2" });
const r2 = P.run(v2.value);
ok(r2.verdict === "not_worth_testing" && r2.test_days > 60, "test: 2 calls/day -> not_worth_testing");

// optional drop param flows through
const v3 = P.validate({ ...q, drop_pct_to_detect: "50" });
ok(P.run(v3.value).drop_pct_to_detect === 50, "test: custom drop detected");

// validation rejections
ok(!P.validate({ ...q, price_b_usd: "0.002" }).ok, "test: same prices rejected");
ok(!P.validate({ ...q, baseline_conversion_pct: "0" }).ok, "test: zero baseline rejected");
ok(!P.validate({ ...q, baseline_conversion_pct: "120" }).ok, "test: baseline > 99 rejected");
ok(!P.validate({ ...q, calls_per_day: "1.5" }).ok, "test: non-integer calls rejected");
ok(!P.validate({ ...q, drop_pct_to_detect: "95" }).ok, "test: drop > 90 rejected");
ok(!P.validate({ price_a_usd: "0.002", price_b_usd: "0.004" }).ok, "test: missing params rejected");
ok(!P.validate({ ...q, price_a_usd: "0" }).ok, "test: zero price rejected");

console.log(`x402-price-test-fit: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
