// x402-price-test-fit: should you A/B test two per-call prices, and how long
// would a trustworthy test take? Analog of the experimentation-samplesize
// calculators every pricing SaaS ships, rebuilt deterministic for x402:
// two-proportion z-test power math on paid-call completion, revenue at stake
// during the test, and the conversion-drop break-even where price B stops
// beating price A. Anchored to the sipiteno.com catalog band (snapshot
// 2026-12-20: 634 priced tools, median $0.002, p90 $0.005). Deterministic
// math, offline, no network. News -> product lane, 20 Dec 2026 sweep j.

const SNAP = "2026-12-20";
const N = 634;
const MEDIAN = 0.002;
const P90 = 0.005;
const Z_A = 1.96; // alpha 0.05 two-sided
const Z_B = 0.842; // power 0.80

function priceTestFit(v) {
  const a = v.price_a_usd;
  const b = v.price_b_usd;
  const calls = v.calls_per_day;
  const p1 = v.baseline_conversion_pct / 100;
  const uplift = v.drop_pct_to_detect;
  const ratio = b / a;

  const p2 = Math.min(0.999, Math.max(0.001, p1 * (1 - uplift / 100)));
  const pbar = (p1 + p2) / 2;
  const denom = p1 - p2;
  const nPerArm = Math.ceil(
    Math.pow(Z_A * Math.sqrt(2 * pbar * (1 - pbar)) + Z_B * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2) / (denom * denom)
  );
  const days = Math.ceil((2 * nPerArm) / calls);
  const revAtStake = Math.abs(b - a) * calls * days * p1;

  const p2equal = (p1 * a) / b;
  const dropEqual = Math.max(0, (1 - p2equal / p1) * 100);

  const checks = [
    {
      check: "price_pair_sanity",
      pass: ratio >= 0.5 && ratio <= 2,
      note: ratio >= 0.5 && ratio <= 2
        ? `pair $${a.toFixed(4)} vs $${b.toFixed(4)} (${(ratio * 100).toFixed(0)}% of A) - a readable test, buyers can actually see the difference`
        : `pair $${a.toFixed(4)} vs $${b.toFixed(4)} differs by ${((ratio - 1) * 100).toFixed(0)}% - extreme pairs muddy the test: buyers react to magnitude, not the experiment`,
    },
    {
      check: "band_anchor",
      pass: true,
      note: `snapshot ${SNAP}: ${N} priced x402 tools, median $${MEDIAN.toFixed(3)}/call, p90 $${P90.toFixed(3)} - both arms should sit in or justify leaving the band`,
    },
    {
      check: "sample_size",
      pass: days <= 60,
      note: days <= 60
        ? `~${nPerArm} paid calls per arm at 80% power / alpha 0.05 - about ${days} days at ${calls} paid calls/day`
        : `~${nPerArm} paid calls per arm means ${days} days at ${calls} paid calls/day - past two months the band changes before the test concludes; decide by band instead`,
    },
    {
      check: "revenue_at_stake",
      pass: revAtStake <= 25,
      note: `testing costs you at most ~$${revAtStake.toFixed(2)} in lost higher-price revenue across the run - keep the stake under roughly a month of realistic MRR`,
    },
    {
      check: "break_even_drop",
      pass: true,
      note: `B only beats A if completion at $${b.toFixed(4)} stays above ${(p2equal * 100).toFixed(1)}% (a drop of up to ${dropEqual.toFixed(1)}% pays off); below that, A is strictly better - read the test against this line`,
    },
  ];

  let verdict, money_note, action;
  if (days > 60) {
    verdict = "not_worth_testing";
    money_note = `at ${calls} paid calls/day a decisive test takes ${days} days - the market band moves first; anchor to the catalog band instead`;
    action = `skip the test: hold the in-band price ($${MEDIAN.toFixed(3)}-$${P90.toFixed(3)}) or take the move you already believe in, and revisit when daily paid calls triple`;
  } else {
    verdict = "test_viable";
    money_note = `${days}-day test, ~$${revAtStake.toFixed(2)} at stake, break-even completion ${(p2equal * 100).toFixed(1)}% on arm B - cheap enough to run to conclusion`;
    action = `run ${days} days at a hard 50/50 split, no peeking before day ${Math.ceil(days / 2)}, then keep the winner and re-anchor with x402-price-anchor-fit`;
  }

  const headline = `price test $${a.toFixed(4)} vs $${b.toFixed(4)}, ${calls} calls/day, ~${days} days per decisive run, ~$${revAtStake.toFixed(2)} at stake - verdict ${verdict}`;

  return {
    snapshot_date: SNAP,
    snapshot_tools: N,
    price_a_usd: a,
    price_b_usd: b,
    calls_per_day: calls,
    baseline_conversion_pct: v.baseline_conversion_pct,
    drop_pct_to_detect: uplift,
    sample_per_arm: nPerArm,
    test_days: days,
    revenue_at_stake_usd: revAtStake,
    break_even_completion_pct: p2equal * 100,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "two-proportion z-test sample size at 80% power / alpha 0.05 on paid-call completion; break-even = p1 * price_a / price_b; anchors: sipiteno.com catalog snapshot 2026-12-20 (634 tools, median $0.002, p90 $0.005). verdict priority: not_worth_testing (test_days > 60), else test_viable.",
  };
}

export const x402PriceTestFitTool = {
  slug: "x402-price-test-fit",
  path: "/api/x402/x402-price-test-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Price Test Fit",
  tags: ["x402", "pricing", "experimentation"],
  description: "Use when you want to A/B test two per-call prices on your x402 API and need the design, not vibes: sample size per arm at 80% power, test duration in days at your paid-call volume, revenue at stake, and the break-even completion rate where price B stops beating price A. Send price_a_usd=, price_b_usd=, calls_per_day=, baseline_conversion_pct= to x402-price-test-fit. Deterministic math, no account, $0.002 on Base.",
  params: {
    price_a_usd: { description: "arm A price per call in USD, number, required" },
    price_b_usd: { description: "arm B price per call in USD, number, required" },
    calls_per_day: { description: "paid call attempts per day across both arms, integer, required" },
    baseline_conversion_pct: { description: "share of paid attempts that complete at price A, percent 1-99, required" },
    drop_pct_to_detect: { description: "completion-rate drop to detect, percent, optional, default 20" },
  },
  required: ["price_a_usd", "price_b_usd", "calls_per_day", "baseline_conversion_pct"],
  exampleQuery: { price_a_usd: "0.002", price_b_usd: "0.004", calls_per_day: "15", baseline_conversion_pct: "80" },
  outputSchema: {
    type: "object",
    properties: {
      snapshot_date: { type: "string" },
      snapshot_tools: { type: "number" },
      price_a_usd: { type: "number" },
      price_b_usd: { type: "number" },
      calls_per_day: { type: "number" },
      baseline_conversion_pct: { type: "number" },
      drop_pct_to_detect: { type: "number" },
      sample_per_arm: { type: "number" },
      test_days: { type: "number" },
      revenue_at_stake_usd: { type: "number" },
      break_even_completion_pct: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["snapshot_date", "snapshot_tools", "price_a_usd", "price_b_usd", "calls_per_day", "baseline_conversion_pct", "drop_pct_to_detect", "sample_per_arm", "test_days", "revenue_at_stake_usd", "break_even_completion_pct", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    snapshot_date: "2026-12-20",
    snapshot_tools: 634,
    price_a_usd: 0.002,
    price_b_usd: 0.004,
    calls_per_day: 15,
    baseline_conversion_pct: 80,
    drop_pct_to_detect: 20,
    sample_per_arm: 123,
    test_days: 17,
    revenue_at_stake_usd: 0.41,
    break_even_completion_pct: 40,
    checks: [
      { check: "price_pair_sanity", pass: true, note: "pair $0.0020 vs $0.0040 (200% of A) - a readable test, buyers can actually see the difference" },
      { check: "band_anchor", pass: true, note: "snapshot 2026-12-20: 634 priced x402 tools, median $0.002/call, p90 $0.005 - both arms should sit in or justify leaving the band" },
      { check: "sample_size", pass: true, note: "~123 paid calls per arm at 80% power / alpha 0.05 - about 17 days at 15 paid calls/day" },
      { check: "revenue_at_stake", pass: true, note: "testing costs you at most ~$0.41 in lost higher-price revenue across the run - keep the stake under roughly a month of realistic MRR" },
      { check: "break_even_drop", pass: true, note: "B only beats A if completion at $0.0040 stays above 40.0% (a drop of up to 50.0% pays off); below that, A is strictly better - read the test against this line" },
    ],
    verdict: "test_viable",
    money_note: "17-day test, ~$0.41 at stake, break-even completion 40.0% on arm B - cheap enough to run to conclusion",
    action: "run 17 days at a hard 50/50 split, no peeking before day 9, then keep the winner and re-anchor with x402-price-anchor-fit",
    headline: "price test $0.0020 vs $0.0040, 15 calls/day, ~17 days per decisive run, ~$0.41 at stake - verdict test_viable",
    formula_note: "two-proportion z-test sample size at 80% power / alpha 0.05 on paid-call completion; break-even = p1 * price_a / price_b; anchors: sipiteno.com catalog snapshot 2026-12-20 (634 tools, median $0.002, p90 $0.005). verdict priority: not_worth_testing (test_days > 60), else test_viable.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const raw = q?.[k];
      const n = Number(raw);
      if (raw === undefined || raw === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const a = num("price_a_usd", { min: 0.0001, max: 100 });
    if (!a.ok) return a;
    const b = num("price_b_usd", { min: 0.0001, max: 100 });
    if (!b.ok) return b;
    if (a.n === b.n) return { ok: false, error: "same_prices", hint: "arm B must differ from arm A" };
    const calls = num("calls_per_day", { int: true, min: 1, max: 10000000 });
    if (!calls.ok) return calls;
    const conv = num("baseline_conversion_pct", { min: 1, max: 99 });
    if (!conv.ok) return conv;
    const dropRaw = q?.drop_pct_to_detect;
    let drop = 20;
    if (dropRaw !== undefined && dropRaw !== "") {
      const d = Number(dropRaw);
      if (!Number.isFinite(d) || d < 1 || d > 90) return { ok: false, error: "bad_drop_pct_to_detect", hint: "drop_pct_to_detect must be 1-90" };
      drop = d;
    }
    return { ok: true, value: { price_a_usd: a.n, price_b_usd: b.n, calls_per_day: calls.n, baseline_conversion_pct: conv.n, drop_pct_to_detect: drop } };
  },
  run(v) {
    return priceTestFit(v);
  },
};
