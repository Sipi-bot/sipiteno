// x402-seller-traction-benchmark: The State of Agents 2026 report (10 Dec
// 2026, Enterprise Onchain, Dune-backed rebuild of x402 on Base/Solana and
// MPP on Tempo) put hard numbers on what a normal x402 seller earns: the
// typical seller took 2 cents for the whole month, only 62 of 11,560 sellers
// paid on Base in November cleared $100, and a seller counts as real buying
// only with 3+ buyers the seller did not fund. 61% of all 2026 payment
// volume went round in a loop (buyer money coming from the seller); that
// share fell to 32% after September. This tool benchmarks a seller's own
// month against those numbers: does it meet the real-buying rule, how far
// is it from the $100 club, how many buyers it needs at the $0.19 average
// real-buyer spend, and whether it has beaten the 1-in-5 three-month
// survivorship rate. News -> product lane from the December 2026
// agentic-economy sweep. Deterministic math, no account, $0.002 on Base.

const round2 = (n) => Math.round(n * 100) / 100;

function sellerTractionBenchmark(v) {
  const REAL_MIN_BUYERS = 3;
  const TYPICAL_SELLER_MONTH_USD = 0.02;
  const CLUB100_THRESHOLD_USD = 100;
  const CLUB100_SELLERS_NOV = 62;
  const SELLERS_PAID_NOV = 11560;
  const SURVIVORSHIP_3M_PCT = 20;
  const AVG_REAL_BUYER_SPEND_USD = 0.19;
  const LOOP_SHARE_ALL_YEAR_PCT = 61;
  const LOOP_SHARE_RECENT_PCT = 32;

  const real_rule_met = v.distinct_paying_wallets >= REAL_MIN_BUYERS;
  const club_gap_usd = round2(Math.max(0, CLUB100_THRESHOLD_USD - v.monthly_gross_usdc));
  const buyers_needed_for_club_at_avg = Math.ceil(CLUB100_THRESHOLD_USD / AVG_REAL_BUYER_SPEND_USD);
  const survivorship_beaten = v.months_active >= 3;
  const single_buyer_dependency = v.top_buyer_share_pct > 60;

  let verdict;
  if (!real_rule_met && v.monthly_gross_usdc < TYPICAL_SELLER_MONTH_USD) verdict = "below_typical_seller";
  else if (!real_rule_met) verdict = "single_buyer_dependency";
  else if (v.monthly_gross_usdc >= CLUB100_THRESHOLD_USD) verdict = "real_buying_in_club100";
  else verdict = "real_rule_met_club_gap";

  const club_note = `only ${CLUB100_SELLERS_NOV} of ${SELLERS_PAID_NOV} sellers paid on Base in November cleared $${CLUB100_THRESHOLD_USD} (about ${(100 * CLUB100_SELLERS_NOV / SELLERS_PAID_NOV).toFixed(1)}%)`;
  const copy = {
    real_buying_in_club100: {
      money_note:
        `you are in the top ${CLUB100_SELLERS_NOV}-seller tier: your month clears the $${CLUB100_THRESHOLD_USD} level that only ${CLUB100_SELLERS_NOV} of ${SELLERS_PAID_NOV} Base sellers reached in November, and you meet the 3+ unfunded-buyer rule that separates real buying from loop volume`,
      action: "protect the buyer base: keep growing distinct unfunded buyers and watch your top-buyer share before it becomes a dependency",
    },
    real_rule_met_club_gap: {
      money_note:
        `you meet the real-buying rule (3+ unfunded buyers) but sit $${club_gap_usd} below the $${CLUB100_THRESHOLD_USD} November club bar - ${club_note}; at the $${AVG_REAL_BUYER_SPEND_USD} average real-buyer spend you need about ${buyers_needed_for_club_at_avg} buyers in a month`,
      action: `grow distinct unfunded buyers toward ${buyers_needed_for_club_at_avg} - raising average spend per buyer from the $${AVG_REAL_BUYER_SPEND_USD} benchmark moves the bar faster than adding calls`,
    },
    single_buyer_dependency: {
      money_note:
        `you miss the real-buying rule with fewer than ${REAL_MIN_BUYERS} unfunded buyers, so your revenue would not count as real buying in the State of Agents methodology and ${single_buyer_dependency ? `your top buyer holds ${v.top_buyer_share_pct}% of it - above the risk line` : "one churn event can zero it"}; loop money was ${LOOP_SHARE_ALL_YEAR_PCT}% of 2026 volume and still ${LOOP_SHARE_RECENT_PCT}% after September`,
      action: "acquire at least 3 independent paying wallets this month before optimizing price or features - the buyer count is the bar every benchmark uses",
    },
    below_typical_seller: {
      money_note:
        `your month is below the typical seller month of $${TYPICAL_SELLER_MONTH_USD} and you have fewer than ${REAL_MIN_BUYERS} unfunded buyers - the bottom of a market where the median seller earns cents and ${LOOP_SHARE_ALL_YEAR_PCT}% of 2026 volume was loop money, not buying`,
      action: "treat the listing as a distribution problem, not a pricing problem: get discovered in catalogs and agent search, then clear the 3-buyer real rule",
    },
  };

  const retention = survivorship_beaten
    ? `you have passed the 3-month mark that only about ${SURVIVORSHIP_3M_PCT}% of sellers survive`
    : `about ${SURVIVORSHIP_3M_PCT}% of sellers are still active at 3 months - survivorship is the first milestone`;

  const headline = `seller traction: $${v.monthly_gross_usdc}/mo from ${v.distinct_paying_wallets} unfunded buyers (${v.top_buyer_share_pct}% top share, ${v.months_active} months live) - verdict ${verdict}`;
  return {
    monthly_gross_usdc: v.monthly_gross_usdc,
    distinct_paying_wallets: v.distinct_paying_wallets,
    real_rule_met,
    club_gap_usd,
    buyers_needed_for_club_at_avg,
    survivorship_beaten,
    single_buyer_dependency,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
    retention_note: retention,
    benchmark_note:
      "benchmarks from State of Agents 2026 (Enterprise Onchain, 10 Dec 2026, Dune): typical seller $0.02/month, 62 of 11,560 Base sellers above $100 in November, real-buying rule = 3+ unfunded buyers, loop share 61% of 2026 falling to 32% post-September, average real-buyer spend $0.19 in November, 1 in 5 sellers active at 3 months.",
    formula_note:
      "real_rule_met = distinct_paying_wallets >= 3; club_gap_usd = max(0, 100 - monthly_gross_usdc); buyers_needed_for_club_at_avg = ceil(100 / 0.19); survivorship_beaten = months_active >= 3; single_buyer_dependency = top_buyer_share_pct > 60; verdict below_typical_seller if not real_rule_met and gross < 0.02, else single_buyer_dependency if not real_rule_met, else real_buying_in_club100 if gross >= 100, else real_rule_met_club_gap.",
  };
}

export const sellerTractionBenchmarkTool = {
  slug: "x402-seller-traction-benchmark",
  fullPreview: true,
  path: "/api/x402/x402-seller-traction-benchmark",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Seller Traction Benchmark",
  tags: ["x402", "payments", "apis"],
  description:
    "x402-seller-traction-benchmark: benchmark your x402 seller month vs State of Agents 2026 (10 Dec): typical seller $0.02/mo, only 62 of 11,560 Base sellers cleared $100 in Nov, real-buying rule = 3+ unfunded buyers, loop share 61% falling to 32%, avg real-buyer spend $0.19, 1 in 5 sellers survive 3 months. Send monthly_gross_usdc=, distinct_paying_wallets=, top_buyer_share_pct=, months_active= for a verdict, $100-club gap and buyer target. Deterministic math, no account, $0.002 on Base.",
  params: {
    monthly_gross_usdc: { description: "your gross paid-call revenue this month, USD value of USDC, required" },
    distinct_paying_wallets: { description: "paying wallets this month that you did not fund yourself, integer 0-1000000, required" },
    top_buyer_share_pct: { description: "share of this month's revenue coming from your single largest buyer, percent 0-100, required" },
    months_active: { description: "months your listing has been live with payments, integer 0-240, required" },
  },
  required: ["monthly_gross_usdc", "distinct_paying_wallets", "top_buyer_share_pct", "months_active"],
  exampleQuery: {
    monthly_gross_usdc: "37.5",
    distinct_paying_wallets: "9",
    top_buyer_share_pct: "48",
    months_active: "4",
  },
  outputSchema: {
    type: "object",
    properties: {
      monthly_gross_usdc: { type: "number" },
      distinct_paying_wallets: { type: "integer" },
      real_rule_met: { type: "boolean" },
      club_gap_usd: { type: "number" },
      buyers_needed_for_club_at_avg: { type: "integer" },
      survivorship_beaten: { type: "boolean" },
      single_buyer_dependency: { type: "boolean" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      retention_note: { type: "string" },
      benchmark_note: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["monthly_gross_usdc", "distinct_paying_wallets", "real_rule_met", "club_gap_usd", "buyers_needed_for_club_at_avg", "survivorship_beaten", "single_buyer_dependency", "verdict", "money_note", "headline", "action", "retention_note", "benchmark_note", "formula_note"],
  },
  outputExample: {
    monthly_gross_usdc: 37.5,
    distinct_paying_wallets: 9,
    real_rule_met: true,
    club_gap_usd: 62.5,
    buyers_needed_for_club_at_avg: 527,
    survivorship_beaten: true,
    single_buyer_dependency: false,
    verdict: "real_rule_met_club_gap",
    money_note:
      "you meet the real-buying rule (3+ unfunded buyers) but sit $62.5 below the $100 November club bar - only 62 of 11560 sellers paid on Base in November cleared $100 (about 0.5%); at the $0.19 average real-buyer spend you need about 527 buyers in a month",
    headline:
      "seller traction: $37.5/mo from 9 unfunded buyers (48% top share, 4 months live) - verdict real_rule_met_club_gap",
    action: "grow distinct unfunded buyers toward 527 - raising average spend per buyer from the $0.19 benchmark moves the bar faster than adding calls",
    retention_note: "you have passed the 3-month mark that only about 20% of sellers survive",
    benchmark_note:
      "benchmarks from State of Agents 2026 (Enterprise Onchain, 10 Dec 2026, Dune): typical seller $0.02/month, 62 of 11,560 Base sellers above $100 in November, real-buying rule = 3+ unfunded buyers, loop share 61% of 2026 falling to 32% post-September, average real-buyer spend $0.19 in November, 1 in 5 sellers active at 3 months.",
    formula_note:
      "real_rule_met = distinct_paying_wallets >= 3; club_gap_usd = max(0, 100 - monthly_gross_usdc); buyers_needed_for_club_at_avg = ceil(100 / 0.19); survivorship_beaten = months_active >= 3; single_buyer_dependency = top_buyer_share_pct > 60; verdict below_typical_seller if not real_rule_met and gross < 0.02, else single_buyer_dependency if not real_rule_met, else real_buying_in_club100 if gross >= 100, else real_rule_met_club_gap.",
  },
  validate(q) {
    const num = (k, opts = {}) => {
      const r = q?.[k];
      const n = Number(r);
      if (r === undefined || r === "" || !Number.isFinite(n)) return { ok: false, error: `missing_${k}`, hint: `send ${k}= as a number` };
      if (opts.int && !Number.isInteger(n)) return { ok: false, error: `bad_${k}`, hint: `${k} must be an integer` };
      if (opts.min !== undefined && n < opts.min) return { ok: false, error: `bad_${k}`, hint: `${k} must be >= ${opts.min}` };
      if (opts.max !== undefined && n > opts.max) return { ok: false, error: `bad_${k}`, hint: `${k} must be <= ${opts.max}` };
      return { ok: true, n };
    };
    const gross = num("monthly_gross_usdc", { min: 0, max: 1000000 });
    if (!gross.ok) return gross;
    const buyers = num("distinct_paying_wallets", { int: true, min: 0, max: 1000000 });
    if (!buyers.ok) return buyers;
    const top = num("top_buyer_share_pct", { min: 0, max: 100 });
    if (!top.ok) return top;
    const months = num("months_active", { int: true, min: 0, max: 240 });
    if (!months.ok) return months;
    return {
      ok: true,
      value: {
        monthly_gross_usdc: gross.n,
        distinct_paying_wallets: buyers.n,
        top_buyer_share_pct: top.n,
        months_active: months.n,
      },
    };
  },
  run(v) {
    return sellerTractionBenchmark(v);
  },
};
