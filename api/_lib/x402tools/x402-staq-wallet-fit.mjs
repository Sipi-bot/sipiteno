// x402-staq-wallet-fit: will your pay-per-call API survive prepaid agent wallets?
// News (2026-12-17, Pine Labs Staq Wallet): India's Pine Labs unveiled Staq Wallet, a
// prepaid wallet where users load a small balance, give each AI agent an explicit
// spending limit, and the agent pays with a single-use credential for the exact
// checkout amount that expires within minutes - merchants see an ordinary online
// payment, no integration. Early access opens with partners in early 2027, online
// stores in India first, then agent platforms and banks.
// The pattern matters beyond India: prepaid agent wallets (Sui vaults, Staq, bank
// agentic controls) all share hard spending ceilings, single-use short-lived
// credentials and per-payment approval records. A pay-per-call API that holds server
// state across calls, charges non-idempotently, or has no adjustment path will break
// inside those ceilings; an API priced per single stateless call is a perfect fit.
// This tool grades prepaid-wallet readiness in four checks.
// Deterministic, offline, no network.
// News -> product lane from the 18 Dec 2026 agentic-economy sweep (sweep h).

const NEWS_ANCHORS = "news anchor (Pine Labs Staq Wallet, announced 2026-12-17): prepaid wallet for AI agent payments - users load a balance, set per-agent spending limits, the agent pays with a single-use credential for the exact amount that expires within minutes, merchants see an ordinary online payment with no integration; early access early 2027, India online stores first";

function staqWalletFit(v) {
  const price = Number(v.price_usd_cents);  // numeric on both call paths (raw exampleQuery strings)
  const stateless = Number(v.stateless_api) === 1;  // coerce: raw exampleQuery strings must match the router path
  const idempotent = Number(v.idempotent_calls) === 1;  // coerce: raw exampleQuery strings must match the router path
  const refund = Number(v.refund_path) === 1;  // coerce: raw exampleQuery strings must match the router path

  const checks = [
    {
      check: "price_fits_wallet_ceiling",
      pass: price <= 50,
      note: price <= 50
        ? `$${(price / 100).toFixed(3)} per call - fits comfortably inside a small prepaid agent balance and typical per-payment caps`
        : `$${(price / 100).toFixed(2)} per call - a single call can consume a large share of a prepaid wallet balance, which pushes agents toward cheaper per-call competitors; consider splitting into a cheaper call plus paid follow-ups`,
    },
    {
      check: "stateless_single_call",
      pass: stateless,
      note: stateless
        ? "no cross-call server state - every call stands alone, so a single-use per-transaction credential covers it cleanly"
        : "API holds state across calls - prepaid single-use credentials are designed for one discrete transaction, so multi-call sessions risk paying twice or dying mid-session",
    },
    {
      check: "idempotent_calls",
      pass: idempotent,
      note: idempotent
        ? "repeated calls with the same inputs return the same result - a retried or replayed credential cannot double-charge the wallet"
        : "calls are not idempotent - a leaked or replayed wallet credential (Staq credentials expire in minutes precisely because reuse is expected) can double-charge; idempotency is the standard defense",
    },
    {
      check: "adjustment_path",
      pass: refund,
      note: refund
        ? "a documented adjustment or refund path exists without holding payer card credentials - disputes resolve against receipts"
        : "no adjustment path - wallet rails put a payment record and receipt in the user's app, and sellers without a refund story collect disputes and app-store style complaints",
    },
  ];

  const passed = [price <= 50, stateless, idempotent, refund].filter(Boolean).length;

  let verdict, money_note, action;
  if (passed === 4) {
    verdict = "wallet_rail_ready";
    money_note = "all four properties hold - this API slots into prepaid agent wallets like Staq (early 2027, India first) with zero changes, and every new wallet rail becomes free distribution";
    action = "state the per-call price in the wallet onboarding listing and keep receipts detailed, since wallet users audit each agent payment line by line";
  } else if (passed >= 2) {
    verdict = "adapt_first";
    money_note = `${passed} of 4 wallet requirements met - Staq-style rails issue single-use credentials for the exact amount against hard ceilings, and the failing checks are exactly where this API would leak money or disputes`;
    action = "fix the failing checks before listing on wallet rails: lower or split the per-call price where needed, make calls stateless and idempotent, document the adjustment path";
  } else {
    verdict = "poor_fit";
    money_note = `${passed} of 4 wallet requirements met - a stateful, non-idempotent API at this price will break inside prepaid ceilings and single-use credentials; wallet buyers will not list it`;
    action = "redesign toward single stateless calls priced inside a small balance first - wallet rails reward exactly that shape, and x402 pay-per-call APIs already have it";
  }

  const headline = `prepaid wallet fit: $${(price / 100).toFixed(3)}/call, stateless ${stateless ? "yes" : "no"}, idempotent ${idempotent ? "yes" : "no"}, refund path ${refund ? "yes" : "no"} - verdict ${verdict}`;

  return {
    price_usd_cents: price,
    stateless_api: stateless,
    idempotent_calls: idempotent,
    refund_path: refund,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: wallet_rail_ready (4/4), adapt_first (2-3/4), poor_fit (0-1/4).`,
  };
}

export const x402StaqWalletFitTool = {
  slug: "x402-staq-wallet-fit",
  path: "/api/x402/x402-staq-wallet-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Staq Wallet Fit",
  tags: ["x402", "payments", "wallets"],
  description: "Use when you need to check whether a pay-per-call API fits prepaid agent wallets - Pine Labs Staq Wallet (17 Dec) gives agents single-use credentials for the exact amount under hard spending ceilings, so stateful, non-idempotent or high-price APIs break while single stateless calls fit by default. Send price_usd_cents=, stateless_api=, idempotent_calls=, refund_path= to x402-staq-wallet-fit. $0.002 on Base.",
  params: {
    price_usd_cents: { description: "price per call in US cents, integer 1-100000, required" },
    stateless_api: { description: "1 if the API holds no state across calls, else 0, required" },
    idempotent_calls: { description: "1 if repeated identical calls cannot double-charge, else 0, required" },
    refund_path: { description: "1 if a documented refund or adjustment path exists, else 0, required" },
  },
  required: ["price_usd_cents", "stateless_api", "idempotent_calls", "refund_path"],
  exampleQuery: {
    price_usd_cents: "5",
    stateless_api: "1",
    idempotent_calls: "0",
    refund_path: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      price_usd_cents: { type: "number" },
      stateless_api: { type: "boolean" },
      idempotent_calls: { type: "boolean" },
      refund_path: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["price_usd_cents", "stateless_api", "idempotent_calls", "refund_path", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    price_usd_cents: 5,
    stateless_api: true,
    idempotent_calls: false,
    refund_path: true,
    checks: [
      { check: "price_fits_wallet_ceiling", pass: true, note: "$0.050 per call - fits comfortably inside a small prepaid agent balance and typical per-payment caps" },
      { check: "stateless_single_call", pass: true, note: "no cross-call server state - every call stands alone, so a single-use per-transaction credential covers it cleanly" },
      { check: "idempotent_calls", pass: false, note: "calls are not idempotent - a leaked or replayed wallet credential (Staq credentials expire in minutes precisely because reuse is expected) can double-charge; idempotency is the standard defense" },
      { check: "adjustment_path", pass: true, note: "a documented adjustment or refund path exists without holding payer card credentials - disputes resolve against receipts" },
    ],
    verdict: "adapt_first",
    money_note: "3 of 4 wallet requirements met - Staq-style rails issue single-use credentials for the exact amount against hard ceilings, and the failing checks are exactly where this API would leak money or disputes",
    action: "fix the failing checks before listing on wallet rails: lower or split the per-call price where needed, make calls stateless and idempotent, document the adjustment path",
    headline: "prepaid wallet fit: $0.050/call, stateless yes, idempotent no, refund path yes - verdict adapt_first",
    formula_note: "news anchor (Pine Labs Staq Wallet, announced 2026-12-17): prepaid wallet for AI agent payments - users load a balance, set per-agent spending limits, the agent pays with a single-use credential for the exact amount that expires within minutes, merchants see an ordinary online payment with no integration; early access early 2027, India online stores first. verdict priority: wallet_rail_ready (4/4), adapt_first (2-3/4), poor_fit (0-1/4).",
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
    const price = num("price_usd_cents", { int: true, min: 1, max: 100000 });
    if (!price.ok) return price;
    const stateless = num("stateless_api", { int: true, min: 0, max: 1 });
    if (!stateless.ok) return stateless;
    const idem = num("idempotent_calls", { int: true, min: 0, max: 1 });
    if (!idem.ok) return idem;
    const refund = num("refund_path", { int: true, min: 0, max: 1 });
    if (!refund.ok) return refund;
    return { ok: true, value: { price_usd_cents: price.n, stateless_api: stateless.n, idempotent_calls: idem.n, refund_path: refund.n } };
  },
  run(v) {
    return staqWalletFit(v);
  },
};
