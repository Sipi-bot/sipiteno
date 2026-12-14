// x402-rail-fit: tells an x402 seller which payment rail fits their per-call
// price before they spread across chains. In the 48 hours to 12 Dec 2026 two
// new rails went live: Cardano activated x402 mainnet settlement (with a
// ~1 ADA CIP-55 minimum output and ~0.17 ADA network fee per transfer) and
// Block joined the x402 Foundation bringing Bitcoin Lightning. A rail is not
// a business model: on Cardano a $0.10 call fails the ledger floor outright
// and a $0.50 call burns ~13% in network fees. This tool takes your price in
// USD and returns a per-rail fit table (fee share, minimum viable price,
// maturity), one of four verdicts (bundle_required, bundle_recommended,
// keep_base, multi_rail_ready), and the bundling math that turns a losing
// crumb price into a viable package. Offline arithmetic, nothing stored.
// Send price_usd=. $0.002 USDC on Base. Preview at
// /api/x402/x402-rail-fit-preview.

const r1 = (x) => Math.round(x * 10) / 10;

// Documented approximations from the Dec 10-12 2026 announcements; not a
// promise. Cardano: 155,381 lovelace base fee + bytes ~= 0.17 ADA per simple
// transfer; CIP-55 min output ~= 1 ADA for a native-token-free output.
const CARDANO_FEE_ADA = 0.17;
const CARDANO_MIN_OUTPUT_ADA = 1;
const DEFAULT_ADA_USD = 0.4;
const LIGHTNING_FEE_PCT = 0.5; // typical routing fee, buyer side
const BASE_FEE_PCT = 0; // seller side; buyer pays gas

export const railFitTool = {
  slug: "x402-rail-fit",
  path: "/api/x402/x402-rail-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Rail Fit",
  tags: ["apis", "payment-rails", "ai-agents"],
  description:
    "Payment-rail fit for x402 sellers: Cardano x402 mainnet went live 10 Dec 2026 with a ~1 ADA minimum output, and Block brought Lightning into the x402 Foundation on 12 Dec, so multi-rail is suddenly an option - but a rail is not a business model. Checks your per-call price against Base USDC, Cardano ADA (fee share, 1 ADA ledger floor) and Lightning, returns a fit table plus one of four verdicts and the bundling math. Send price_usd=. $0.002 on Base. Preview at /api/x402/x402-rail-fit-preview.",
  params: {
    price_usd: { description: "your per-call price in USD, e.g. 0.5" },
    ada_price_usd: { description: "optional ADA/USD rate for exact math, default 0.40" },
  },
  required: ["price_usd"],
  exampleQuery: { price_usd: "0.5" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, price_usd: { type: "number" }, "ada_price_usd": { "type": "number" }, "rails": { "type": "array" }, "bundling": { "type": "object" }, "headline": { "type": "string" }, "action": { "type": "string" }, "money_note": { "type": "string" }, "news_context": { "type": "object" } },
  },
  outputExample: {
      "verdict": "bundle_recommended",
      "price_usd": 0.5,
      "ada_price_usd": 0.4,
      "rails": [
        {
          "rail": "base_usdc",
          "status": "mature",
          "seller_fee_pct": 0,
          "min_viable_usd": 0.001,
          "fits": true,
          "note": "no seller-side fee, no ledger floor, buyer pays gas - always fits, this is the default"
        },
        {
          "rail": "cardano_ada",
          "status": "live since 10 Dec 2026",
          "seller_fee_pct": 13.6,
          "min_viable_usd": 0.4,
          "fits": true,
          "note": "price is 1.3 ADA, network fee 0.17 ADA = 13.6% of the sale, buyer pays it"
        },
        {
          "rail": "lightning_btc",
          "status": "new, Block joined x402 Foundation 12 Dec 2026",
          "seller_fee_pct": 0.5,
          "min_viable_usd": 0.001,
          "fits": true,
          "note": "instant, sub-cent routing, buyer side - technically fits any price, adoption is early"
        }
      ],
      "bundling": {
        "recommended_bundle_calls": 2,
        "bundle_price_usd": 1,
        "bundle_fee_share_pct": 6.8,
        "note": "2 calls bundled into one $1 sale cut the Cardano fee share from 13.6% to 6.8%"
      },
      "headline": "Cardano works but fees eat 13.6% of a $0.5 call - bundle 2 calls into one $1 sale and the fee drops to 6.8%",
      "action": "sell the bundle as a priced report, keep per-call pricing on Base only",
      "money_note": "all-or-nothing: an unsellable rail integration costs you days of work and zero revenue, so fit the rail to the price, not the price to the rail",
      "news_context": {
        "source": "Cardano Foundation x402 mainnet announcement 10 Dec 2026; Block x402 Foundation Lightning 12 Dec 2026; fee figures are documented approximations",
        "cardano_fee_ada": 0.17,
        "cardano_min_output_ada": 1,
        "note": "static reference rates, not a price oracle; pass ada_price_usd= for exact math"
      }
    },
  validate(q) {
    const out = {};
    if (q?.price_usd === undefined) return { ok: false, error: "price_usd_required" };
    const p = Number(q.price_usd);
    if (!Number.isFinite(p)) return { ok: false, error: "price_usd_not_a_number" };
    if (p <= 0) return { ok: false, error: "price_usd_must_be_positive" };
    if (p > 10000) return { ok: false, error: "price_usd_too_high_max_10000" };
    out.price_usd = p;
    let ada = DEFAULT_ADA_USD;
    if (q?.ada_price_usd !== undefined) {
      const a = Number(q.ada_price_usd);
      if (!Number.isFinite(a)) return { ok: false, error: "ada_price_usd_not_a_number" };
      if (a < 0.05 || a > 5) return { ok: false, error: "ada_price_usd_out_of_range_0.05_to_5" };
      ada = a;
    }
    out.ada_price_usd = ada;
    return { ok: true, value: out };
  },
  async run(v) {
    const { price_usd, ada_price_usd: adaUsd } = v;

    const cardanoMinUsd = CARDANO_MIN_OUTPUT_ADA * adaUsd;
    const priceAda = price_usd / adaUsd;
    const cardanoFeeSharePct = priceAda > 0 ? (CARDANO_FEE_ADA / priceAda) * 100 : Infinity;
    const cardanoFitsLedger = price_usd >= cardanoMinUsd;

    const rails = [
      {
        rail: "base_usdc",
        status: "mature",
        seller_fee_pct: BASE_FEE_PCT,
        min_viable_usd: 0.001,
        fits: true,
        note: "no seller-side fee, no ledger floor, buyer pays gas - always fits, this is the default",
      },
      {
        rail: "cardano_ada",
        status: "live since 10 Dec 2026",
        seller_fee_pct: cardanoFitsLedger ? r1(cardanoFeeSharePct) : null,
        min_viable_usd: r1(cardanoMinUsd * 100) / 100,
        fits: cardanoFitsLedger,
        note: cardanoFitsLedger
          ? `price is ${r1(priceAda)} ADA, network fee ${CARDANO_FEE_ADA} ADA = ${r1(cardanoFeeSharePct)}% of the sale, buyer pays it`
          : `under the ~1 ADA CIP-55 minimum output at ${r1(cardanoMinUsd * 100) / 100} USD - the ledger rejects the payment`,
      },
      {
        rail: "lightning_btc",
        status: "new, Block joined x402 Foundation 12 Dec 2026",
        seller_fee_pct: LIGHTNING_FEE_PCT,
        min_viable_usd: 0.001,
        fits: true,
        note: "instant, sub-cent routing, buyer side - technically fits any price, adoption is early",
      },
    ];

    let verdict;
    let headline;
    let action;
    let bundling;

    if (!cardanoFitsLedger) {
      verdict = "bundle_required";
      bundling = {
        recommended_bundle_calls: null,
        note: `no bundle fixes Cardano below ${r1(cardanoMinUsd * 100) / 100} USD per call - either raise the price past the floor or stay on Base and Lightning only`,
      };
      headline = `your $${r1(price_usd)} call cannot exist on Cardano: the ~1 ADA minimum output floor sits at $${r1(cardanoMinUsd * 100) / 100} - a rail is not a business model`;
      action = `stay on Base USDC (and optionally Lightning); if you want Cardano buyers, repackage the ${Math.max(1, Math.ceil(cardanoMinUsd / Math.max(price_usd, 0.001)))}-call package as one priced report`;
    } else if (cardanoFeeSharePct > 10) {
      const bundleCalls = Math.max(2, Math.ceil((CARDANO_FEE_ADA * 10) / priceAda));
      const bundlePrice = bundleCalls * price_usd;
      const bundleFeeShare = (CARDANO_FEE_ADA / (bundlePrice / adaUsd)) * 100;
      verdict = "bundle_recommended";
      bundling = {
        recommended_bundle_calls: bundleCalls,
        bundle_price_usd: r1(bundlePrice * 100) / 100,
        bundle_fee_share_pct: r1(bundleFeeShare),
        note: `${bundleCalls} calls bundled into one $${r1(bundlePrice * 100) / 100} sale cut the Cardano fee share from ${r1(cardanoFeeSharePct)}% to ${r1(bundleFeeShare)}%`,
      };
      headline = `Cardano works but fees eat ${r1(cardanoFeeSharePct)}% of a $${r1(price_usd)} call - bundle ${bundleCalls} calls into one $${r1(bundlePrice * 100) / 100} sale and the fee drops to ${r1(bundleFeeShare)}%`;
      action = "sell the bundle as a priced report, keep per-call pricing on Base only";
    } else if (price_usd >= 2) {
      verdict = "multi_rail_ready";
      bundling = null;
      headline = `$${r1(price_usd)} per call clears every rail: Cardano fee share ${r1(cardanoFeeSharePct)}%, Lightning ${LIGHTNING_FEE_PCT}%, Base 0% - you can list on all three`;
      action = "add Cardano and Lightning endpoints for the same data; multi-rail widens the buyer pool without changing the product";
    } else {
      verdict = "keep_base";
      bundling = null;
      headline = `$${r1(price_usd)} fits Base (0% fee) and Lightning (${LIGHTNING_FEE_PCT}%); Cardano fee share is ${r1(cardanoFeeSharePct)}% - not worth the integration yet`;
      action = "keep everything on Base USDC, revisit multi-rail when the price or the Cardano buyer pool grows";
    }

    return {
      ok: true,
      result: {
        verdict,
        price_usd,
        ada_price_usd: adaUsd,
        rails,
        bundling,
        headline,
        action,
        money_note: "all-or-nothing: an unsellable rail integration costs you days of work and zero revenue, so fit the rail to the price, not the price to the rail",
        news_context: {
          source: "Cardano Foundation x402 mainnet announcement 10 Dec 2026; Block x402 Foundation Lightning 12 Dec 2026; fee figures are documented approximations",
          cardano_fee_ada: CARDANO_FEE_ADA,
          cardano_min_output_ada: CARDANO_MIN_OUTPUT_ADA,
          note: "static reference rates, not a price oracle; pass ada_price_usd= for exact math",
        },
      },
    };
  },
};
