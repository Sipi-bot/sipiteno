// x402-real-volume-audit: will your x402 metrics survive tracker screens?
// News (Agent Pay Tracker, live weekly wallet-level data): of 442,419 Base
// x402 payments worth $270,548 (7 days), only 189,329 payments (43%) passed
// every wallet-level screen - self-payments, circular flows, merchant-funded
// buyers, dust spam - and carried just $23,150 (9% of volume). Solana
// (sampled): 67,889 payments worth $67,004, 53% of volume real. Combined:
// 510,308 payments / $337,552, 17% of volume passed. The tracker replaces
// its older merchant-level estimate (x402scan homepage 30d: 2,959,012 tx /
// $1,179,117; screen estimated ~36% of tx, ~99% of volume real).
// Sellers quoting raw settlement counts get read as wash. This tool
// simulates the four screens on stats the seller already knows.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep d).

const NEWS_ANCHORS = "news anchors (Agent Pay Tracker, wallet-level screens, 7-day Base sample): 442,419 payments / $270,548, only 9% of volume passed the screens (self-payments, circular flows, merchant-funded buyers, dust spam); Solana sampled 53%; combined 17%; older merchant-level screen of x402scan 30d (2.96M tx / $1.18M) estimated ~36% of tx, ~99% of merchant volume real";

function realVolumeAudit(v) {
  const self_pay = v.self_payment_share_pct;
  const mf = v.merchant_funded_share_pct;
  const circular = v.circular_flow_suspected === 1;
  const micro = v.price_usd < 0.005;

  const checks = [
    {
      check: "self_payment_screen",
      pass: self_pay < 5,
      note: self_pay >= 20
        ? `${self_pay}% of your settlements are self-payments - wallet-level trackers screen these out first, and they are the biggest reason 91% of Base volume fails the screens`
        : self_pay >= 5
          ? `${self_pay}% self-payments is above a clean mix - trackers flag seller-funded wallets as wash`
          : `${self_pay}% self-payments passes the self-payment screen`,
    },
    {
      check: "merchant_funded_screen",
      pass: mf < 5,
      note: mf >= 20
        ? `${mf}% of your buyers are funded by you (rebates, subsidized wallets) - the merchant-funded screen removes them from real revenue`
        : mf >= 5
          ? `${mf}% merchant-funded buyers will partially fail the screen - report them separately if you must subsidize`
          : `${mf}% merchant-funded buyers passes the screen`,
    },
    {
      check: "circular_flow_screen",
      pass: !circular,
      note: circular
        ? "a circular flow (your payee funds a wallet that pays you back) is the hardest wash pattern to defend - trackers and auditors read it as manufactured volume"
        : "no circular flows reported - your volume chain ends at external wallets",
    },
    {
      check: "dust_price_screen",
      pass: !micro,
      note: micro
        ? `price $${v.price_usd} is below $0.005 - the dust-spam screen drops sub-half-cent payments, and the ecosystem average agent payment is around $0.05 (Allium Q3) so settlement counts at this band read as spam`
        : `price $${v.price_usd} clears the dust band - each settlement reads as a real purchase, not spam`,
    },
  ];

  let verdict, money_note, action;
  if (self_pay >= 20 || mf >= 20 || circular) {
    verdict = "not_reportable";
    money_note = "your mix fails the wallet-level screens outright - self-payments above 20%, merchant-funded above 20%, or a circular flow put you in the wash territory that makes 91% of Base volume disappear under real-revenue accounting";
    action = "cut self-payments and subsidies below 5% each, end any circular flows, and only then quote numbers publicly - pre-screening yourself is cheaper than being screened";
  } else if (self_pay < 5 && mf < 5 && !micro) {
    verdict = "likely_passed";
    money_note = `self-payments ${self_pay}%, merchant-funded ${mf}%, no circular flows, price above the dust band - your settlements would survive every tracker screen, placing you in the real-revenue minority (9% of Base volume, 53% on Solana)`;
    action = "report distinct payers and dollars with a methodology note, and claim a real-revenue merchant page where trackers offer one - honest attribution converts the trust gap into a selling point";
  } else {
    verdict = "partially_screened";
    money_note = `your mix sits between the screens: some volume survives (${self_pay}% self-pay, ${mf}% merchant-funded${micro ? ", sub-dust pricing" : ""}) - the Base market shows 43% of payments but only 9% of volume passing, so partial mixes read as thin`;
    action = "report your cleaned subset explicitly (external wallets, above-dust price) instead of raw counts, and re-run after one clean month";
  }

  const headline = `real volume audit: self-pay ${self_pay}%, merchant-funded ${mf}%, circular ${circular ? "yes" : "no"} - verdict ${verdict}`;

  return {
    self_payment_share_pct: self_pay,
    merchant_funded_share_pct: mf,
    circular_flow_suspected: circular,
    price_usd: v.price_usd,
    settlements_30d: v.settlements_30d,
    ecosystem_baselines: { base_real_volume_share_pct: 9, solana_real_volume_share_pct: 53, combined_real_volume_share_pct: 17 },
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: not_reportable (self-pay >= 20% or merchant-funded >= 20% or circular flow), likely_passed (self-pay < 5%, merchant-funded < 5%, price >= 0.005), partially_screened (rest).`,
  };
}

export const x402RealVolumeAuditTool = {
  slug: "x402-real-volume-audit",
  path: "/api/x402/x402-real-volume-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Real Volume Audit",
  tags: ["x402", "payments", "apis"],
  description: "Use when you need to know if your numbers survive wallet-level screens - trackers reading the Base ledger found only 9% of volume real, Solana 53%, combined 17%, because self-payments, circular flows, merchant-funded buyers and dust spam get screened out, so raw counts read as wash. Send self_payment_share_pct=, merchant_funded_share_pct=, circular_flow_suspected=, price_usd=, settlements_30d= to x402-real-volume-audit. $0.002 on Base.",
  params: {
    self_payment_share_pct: { description: "share of settlements paid by wallets you control, percent 0-100, required" },
    merchant_funded_share_pct: { description: "share of buyers funded by you (rebates, subsidized wallets), percent 0-100, required" },
    circular_flow_suspected: { description: "1 if a wallet you fund pays you back, else 0, required" },
    price_usd: { description: "your price per call in USD, number, required" },
    settlements_30d: { description: "your settled calls in 30 days, integer, required" },
  },
  required: ["self_payment_share_pct", "merchant_funded_share_pct", "circular_flow_suspected", "price_usd", "settlements_30d"],
  exampleQuery: {
    self_payment_share_pct: "2",
    merchant_funded_share_pct: "3",
    circular_flow_suspected: "0",
    price_usd: "0.005",
    settlements_30d: "220",
  },
  outputSchema: {
    type: "object",
    properties: {
      self_payment_share_pct: { type: "number" },
      merchant_funded_share_pct: { type: "number" },
      circular_flow_suspected: { type: "boolean" },
      price_usd: { type: "number" },
      settlements_30d: { type: "number" },
      ecosystem_baselines: { type: "object" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["self_payment_share_pct", "merchant_funded_share_pct", "circular_flow_suspected", "price_usd", "settlements_30d", "ecosystem_baselines", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    self_payment_share_pct: 2,
    merchant_funded_share_pct: 3,
    circular_flow_suspected: false,
    price_usd: 0.005,
    settlements_30d: 220,
    ecosystem_baselines: { base_real_volume_share_pct: 9, solana_real_volume_share_pct: 53, combined_real_volume_share_pct: 17 },
    checks: [
      { check: "self_payment_screen", pass: true, note: "2% self-payments passes the self-payment screen" },
      { check: "merchant_funded_screen", pass: true, note: "3% merchant-funded buyers passes the screen" },
      { check: "circular_flow_screen", pass: true, note: "no circular flows reported - your volume chain ends at external wallets" },
      { check: "dust_price_screen", pass: true, note: "price $0.005 clears the dust band - each settlement reads as a real purchase, not spam" },
    ],
    verdict: "likely_passed",
    money_note: "self-payments 2%, merchant-funded 3%, no circular flows, price above the dust band - your settlements would survive every tracker screen, placing you in the real-revenue minority (9% of Base volume, 53% on Solana)",
    action: "report distinct payers and dollars with a methodology note, and claim a real-revenue merchant page where trackers offer one - honest attribution converts the trust gap into a selling point",
    headline: "real volume audit: self-pay 2%, merchant-funded 3%, circular no - verdict likely_passed",
    formula_note: "news anchors (Agent Pay Tracker, wallet-level screens, 7-day Base sample): 442,419 payments / $270,548, only 9% of volume passed the screens (self-payments, circular flows, merchant-funded buyers, dust spam); Solana sampled 53%; combined 17%; older merchant-level screen of x402scan 30d (2.96M tx / $1.18M) estimated ~36% of tx, ~99% of merchant volume real. verdict priority: not_reportable (self-pay >= 20% or merchant-funded >= 20% or circular flow), likely_passed (self-pay < 5%, merchant-funded < 5%, price >= 0.005), partially_screened (rest).",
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
    const selfPay = num("self_payment_share_pct", { min: 0, max: 100 });
    if (!selfPay.ok) return selfPay;
    const mf = num("merchant_funded_share_pct", { min: 0, max: 100 });
    if (!mf.ok) return mf;
    const circ = num("circular_flow_suspected", { int: true, min: 0, max: 1 });
    if (!circ.ok) return circ;
    const price = num("price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const setts = num("settlements_30d", { int: true, min: 0, max: 100000000 });
    if (!setts.ok) return setts;
    return { ok: true, value: { self_payment_share_pct: selfPay.n, merchant_funded_share_pct: mf.n, circular_flow_suspected: circ.n, price_usd: price.n, settlements_30d: setts.n } };
  },
  run(v) {
    return realVolumeAudit(v);
  },
};
