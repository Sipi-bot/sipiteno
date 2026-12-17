// x402-payer-quality-classifier: are your x402 payments real buyers or bots?
// News (2026-12-17, CipherHouse on dev.to): a 30-day Base snapshot classified
// 89,559 payments from 4,508 payers - 57.3% script-like (same micropayment
// amount repeated, one payTo hammered, machine-timed), 35.1% operator-test
// (payer funded by the seller's own payTo or the same funder), 7.5%
// agent-like, 0.1% human-like. The asymmetry that matters: the 17 human-like
// payers paid 10.8% of classified USDC value because bots pay fractions of a
// cent. Sellers quoting "settlement counts" are quoting the manufacturable
// number. This tool grades your own payer mix from stats you already have.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep c).

const NEWS_ANCHORS = "news anchors (CipherHouse Base snapshot, 2026-12-17, 18 Nov to 17 Dec window, 89,559 payments, 4,508 payers): script-like 57.3% of payments, operator-test 35.1%, agent-like 7.5%, human-like 0.1% of payers yet 10.8% of value; counts are manufacturable, dollars less so";

function payerQuality(v) {
  const repeat = v.repeat_amount_share_pct;
  const hammer = v.payments_per_payer_30d;
  const self_funded = v.same_funder_suspected === 1;
  const micro = v.price_usd < 0.01;

  const checks = [
    {
      check: "repeat_amounts_script_signal",
      pass: repeat < 25,
      note: repeat >= 50
        ? `${repeat}% of your payments repeat the exact same amount - the top script-like signal in the Base study (57.3% of classified payments were script-like)`
        : repeat >= 25
          ? `${repeat}% same-amount payments is a mixed signal - the study's script-like band starts around half`
          : `${repeat}% same-amount payments looks organic - script-heavy catalogs sit far above this`,
    },
    {
      check: "hammer_rate",
      pass: hammer < 200,
      note: hammer >= 200
        ? `${hammer} payments per payer in 30 days is machine-paced - humans do not buy ${hammer} times a month`
        : `${hammer} payments per payer in 30 days is within human or agent-orchestrated pacing`,
    },
    {
      check: "self_funding_operator_test",
      pass: !self_funded,
      note: self_funded
        ? "a payer funded by your own payTo or your funder is an operator-test wallet - 35.1% of classified Base payments were exactly this, and they measure nothing"
        : "no known operator-test wallets in your mix - your settled count is not inflated by self-dealing",
    },
    {
      check: "micro_price_count_inflation",
      pass: !micro,
      note: micro
        ? `price $${v.price_usd} is sub-cent - the study shows bots pay fractions of a cent, so settlement COUNT at this price band is the most manufacturable metric in the ecosystem`
        : `price $${v.price_usd} is above the fraction-of-a-cent band - each settlement carries real margin`,
    },
  ];

  let verdict, money_note, action;
  if (self_funded && repeat >= 50) {
    verdict = "wash_risk_high";
    money_note = "self-funded payers plus a dominant repeat amount is the operator-test + script-like profile that made 92.4% of classified Base payments artificial - any directory or buyer auditing your numbers will read them as manufactured";
    action = "stop the cron or load-test wallet now, report your mix with real distinct payers, and let organic settlements rebuild the signal before you quote volume anywhere";
  } else if (repeat >= 50 || hammer >= 200) {
    verdict = "bot_dominant";
    money_note = `repeat amounts at ${repeat}% or ${hammer} payments per payer puts you in the script-like pattern that dominated the Base study (57.3% of payments) - your settlement count says bots, your dollar value is what actually matters`;
    action = "report DOLLAR value and distinct payers, not settlement counts; identify the scripted wallet (one amount, machine timing) and decide whether it is your own test traffic or a scraper you should keep pricing at cost";
  } else if (repeat >= 25) {
    verdict = "mixed_quality";
    money_note = `${repeat}% same-amount payments is above organic but below the script-like band - you have real buyers plus at least one scripted pattern`;
    action = "find the repeating wallet, keep it if it is a legit integrator (give it a flat-rate key instead of per-call micropayments), and re-run this check after 30 days of clean traffic";
  } else {
    verdict = "healthy_mix";
    money_note = `repeat amounts at ${repeat}%, ${hammer} payments per payer, no known self-funding - your mix is inside the organic band even though the ecosystem-wide study found only 7.5% agent-like and 0.1% human-like payers`;
    action = "quote distinct payers and dollar value in listings; the trust gap (only 18 of 1,834 services delivery-verified per x402 List) makes an honest payer story a selling point";
  }

  const headline = `payer quality: ${repeat}% repeat amounts, ${hammer} payments/payer 30d, self-funded ${self_funded ? "yes" : "no"} - verdict ${verdict}`;

  return {
    repeat_amount_share_pct: repeat,
    payments_per_payer_30d: hammer,
    distinct_payers_30d: v.distinct_payers_30d,
    price_usd: v.price_usd,
    same_funder_suspected: self_funded,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: wash_risk_high (same_funder_suspected and repeat >= 50), bot_dominant (repeat >= 50 or payments_per_payer >= 200), mixed_quality (repeat >= 25), healthy_mix (rest).`,
  };
}

export const x402PayerQualityClassifierTool = {
  slug: "x402-payer-quality-classifier",
  path: "/api/x402/x402-payer-quality-classifier",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Payer Quality Classifier",
  tags: ["x402", "payments", "apis"],
  description: "Use when you need to know if your x402 settlements are real buyers or bots - a 2026-12-17 Base study classified 57.3% of payments script-like, 35.1% operator self-dealing, only 7.5% agent-like, yet humans carried 10.8% of value. Send repeat_amount_share_pct=, payments_per_payer_30d=, distinct_payers_30d=, price_usd=, same_funder_suspected= to x402-payer-quality-classifier. $0.002 on Base.",
  params: {
    repeat_amount_share_pct: { description: "share of your 30d payments with the exact same amount, percent 0-100, required" },
    payments_per_payer_30d: { description: "average settled calls per payer in 30 days, number, required" },
    distinct_payers_30d: { description: "distinct paying wallets in 30 days, integer, required" },
    price_usd: { description: "your price per call in USD, number, required" },
    same_funder_suspected: { description: "1 if any payer was funded by your own payTo or your funder, else 0, required" },
  },
  required: ["repeat_amount_share_pct", "payments_per_payer_30d", "distinct_payers_30d", "price_usd", "same_funder_suspected"],
  exampleQuery: {
    repeat_amount_share_pct: "60",
    payments_per_payer_30d: "240",
    distinct_payers_30d: "3",
    price_usd: "0.02",
    same_funder_suspected: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      repeat_amount_share_pct: { type: "number" },
      payments_per_payer_30d: { type: "number" },
      distinct_payers_30d: { type: "number" },
      price_usd: { type: "number" },
      same_funder_suspected: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["repeat_amount_share_pct", "payments_per_payer_30d", "distinct_payers_30d", "price_usd", "same_funder_suspected", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    repeat_amount_share_pct: 60,
    payments_per_payer_30d: 240,
    distinct_payers_30d: 3,
    price_usd: 0.02,
    same_funder_suspected: false,
    checks: [
      { check: "repeat_amounts_script_signal", pass: false, note: "60% of your payments repeat the exact same amount - the top script-like signal in the Base study (57.3% of classified payments were script-like)" },
      { check: "hammer_rate", pass: false, note: "240 payments per payer in 30 days is machine-paced - humans do not buy 240 times a month" },
      { check: "self_funding_operator_test", pass: true, note: "no known operator-test wallets in your mix - your settled count is not inflated by self-dealing" },
      { check: "micro_price_count_inflation", pass: true, note: "price $0.02 is above the fraction-of-a-cent band - each settlement carries real margin" },
    ],
    verdict: "bot_dominant",
    money_note: "repeat amounts at 60% or 240 payments per payer puts you in the script-like pattern that dominated the Base study (57.3% of payments) - your settlement count says bots, your dollar value is what actually matters",
    action: "report DOLLAR value and distinct payers, not settlement counts; identify the scripted wallet (one amount, machine timing) and decide whether it is your own test traffic or a scraper you should keep pricing at cost",
    headline: "payer quality: 60% repeat amounts, 240 payments/payer 30d, self-funded no - verdict bot_dominant",
    formula_note: "news anchors (CipherHouse Base snapshot, 2026-12-17, 18 Nov to 17 Dec window, 89,559 payments, 4,508 payers): script-like 57.3% of payments, operator-test 35.1%, agent-like 7.5%, human-like 0.1% of payers yet 10.8% of value; counts are manufacturable, dollars less so. verdict priority: wash_risk_high (same_funder_suspected and repeat >= 50), bot_dominant (repeat >= 50 or payments_per_payer >= 200), mixed_quality (repeat >= 25), healthy_mix (rest).",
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
    const repeat = num("repeat_amount_share_pct", { min: 0, max: 100 });
    if (!repeat.ok) return repeat;
    const hammer = num("payments_per_payer_30d", { min: 0, max: 1000000 });
    if (!hammer.ok) return hammer;
    const payers = num("distinct_payers_30d", { int: true, min: 0, max: 100000000 });
    if (!payers.ok) return payers;
    const price = num("price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const funder = num("same_funder_suspected", { int: true, min: 0, max: 1 });
    if (!funder.ok) return funder;
    return { ok: true, value: { repeat_amount_share_pct: repeat.n, payments_per_payer_30d: hammer.n, distinct_payers_30d: payers.n, price_usd: price.n, same_funder_suspected: funder.n } };
  },
  run(v) {
    return payerQuality(v);
  },
};
