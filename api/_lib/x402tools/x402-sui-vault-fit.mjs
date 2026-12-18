// x402-sui-vault-fit: is your x402 API ready for vault-funded agent catalogs like Sui?
// News (2026-12-17, Mysten Labs): Sui Agent Payments launched on Sui Mainnet in public
// beta, built on x402 - users deposit USDC into a self-custodied smart-contract vault,
// authorize their agent with a total budget, per-payment cap and expiration, and the
// agent pays for 50+ catalog API services per call, with onchain receipts. The agent
// harness connects through Sui's MCP server. This is the first chain beyond Base with
// a live x402 catalog open for services, and it signals where catalogs are going:
// vault-enforced budgets, per-call pricing, onchain receipts.
// A Base-locked x402 API (challenge headers that hard-code Base, pricing that does not
// fit per-payment caps, no public input schema) cannot be listed there; a clean
// per-call USDC API with a declared-challenge and public schema can be added to a
// catalog of 50+ services immediately.
// This tool grades Sui-catalog readiness in four checks.
// Deterministic, offline, no network.
// News -> product lane from the 18 Dec 2026 agentic-economy sweep (sweep h).

const NEWS_ANCHORS = "news anchor (Sui Agent Payments, public beta 2026-12-17): x402 on Sui Mainnet - 50+ catalog API services, users deposit USDC into a self-custodied vault with total budget, per-payment cap and expiration, agents pay per call with onchain receipts, harness connects via MCP server";

function suiVaultFit(v) {
  const price = Number(v.price_per_call_cents);  // numeric on both call paths (raw exampleQuery strings)
  const usdc = Number(v.supports_usdc) === 1;  // coerce: raw exampleQuery strings must match the router path
  const baseLocked = Number(v.base_locked) === 1;  // coerce: raw exampleQuery strings must match the router path
  const schema = Number(v.public_schema) === 1;  // coerce: raw exampleQuery strings must match the router path

  const checks = [
    {
      check: "usdc_pricing",
      pass: usdc,
      note: usdc
        ? "priced in USDC - the vault rail settles in USDC, so no quoting or FX work is needed to list"
        : "not priced in USDC - the Sui vault pays USDC per call, so a non-USDC price needs a conversion layer before any catalog listing",
    },
    {
      check: "not_base_locked",
      pass: !baseLocked,
      note: !baseLocked
        ? "challenge and settlement not hard-locked to Base - x402 V2 multi-chain challenges can name Sui without an API redesign"
        : "challenge and settlement hard-locked to Base URLs - Sui's catalog pays on Sui, so a Base-locked envelope fails there; the fix is a chain parameter in the challenge, not a new API",
    },
    {
      check: "price_fits_per_payment_cap",
      pass: price <= 10,
      note: price <= 10
        ? `$${(price / 100).toFixed(2)} per call - sits inside typical vault per-payment caps, so agents can call it repeatedly without hitting the ceiling`
        : `$${(price / 100).toFixed(2)} per call - likely above a vault per-payment cap, which makes the API uncallable for budgeted agents; vault users set caps to bound damage per call`,
    },
    {
      check: "public_input_schema",
      pass: schema,
      note: schema
        ? "public input schema in the API spec - catalogs list services machine-readably, and agents validate arguments against the schema before paying"
        : "no public input schema - catalog listing requires a machine-readable contract; without it the service cannot be indexed by catalog agents at all",
    },
  ];

  const passed = [usdc, !baseLocked, price <= 10, schema].filter(Boolean).length;

  let verdict, money_note, action;
  if (passed === 4) {
    verdict = "sui_catalog_ready";
    money_note = "all four properties hold - this API could sit in a Sui Agent Payments-style catalog (50+ services live since 17 Dec) alongside its Base listing, and every new vault-funded chain catalog becomes free distribution";
    action = "prepare a chain-parameter challenge variant and submit to the Sui catalog while it is in beta and early listings still get discovery attention";
  } else if (passed >= 2) {
    verdict = "adapt_first";
    money_note = `${passed} of 4 catalog requirements met - the Sui vault pays USDC per call under per-payment caps and needs a machine-readable contract, and the failing checks block listing rather than degrade it`;
    action = "close the failing checks in order: USDC pricing, chain-parameter challenge, per-call price inside caps, public input schema - then submit";
  } else {
    verdict = "base_only_fine";
    money_note = `${passed} of 4 catalog requirements met - this API is not near catalog-ready for vault rails; fixing it means changing pricing shape and envelope, which only makes sense after the Base listing proves demand`;
    action = "stay on Base, watch whether vault-funded catalogs drive meaningful volume, and revisit multi-chain only if per-call demand justifies the envelope work";
  }

  const headline = `Sui catalog fit: USDC ${usdc ? "yes" : "no"}, base-locked ${baseLocked ? "yes" : "no"}, $${(price / 100).toFixed(2)}/call, schema ${schema ? "public" : "missing"} - verdict ${verdict}`;

  return {
    price_per_call_cents: price,
    supports_usdc: usdc,
    base_locked: baseLocked,
    public_schema: schema,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: sui_catalog_ready (4/4), adapt_first (2-3/4), base_only_fine (0-1/4).`,
  };
}

export const x402SuiVaultFitTool = {
  slug: "x402-sui-vault-fit",
  path: "/api/x402/x402-sui-vault-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Sui Vault Fit",
  tags: ["x402", "sui", "distribution"],
  description: "Use when you need to check whether an x402 API can list on vault-funded agent catalogs like Sui Agent Payments - Sui Mainnet beta (17 Dec) runs 50+ services on x402 with USDC vaults, per-payment caps and machine-readable contracts, so Base-locked, non-USDC or schema-less APIs cannot list while clean per-call APIs can. Send supports_usdc=, base_locked=, price_per_call_cents=, public_schema= to x402-sui-vault-fit. $0.002 on Base.",
  params: {
    supports_usdc: { description: "1 if the API is priced in USDC, else 0, required" },
    base_locked: { description: "1 if the 402 challenge and settlement are hard-locked to Base, else 0, required" },
    price_per_call_cents: { description: "price per call in US cents, integer 1-100000, required" },
    public_schema: { description: "1 if a public machine-readable input schema exists, else 0, required" },
  },
  required: ["supports_usdc", "base_locked", "price_per_call_cents", "public_schema"],
  exampleQuery: {
    supports_usdc: "1",
    base_locked: "1",
    price_per_call_cents: "2",
    public_schema: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      price_per_call_cents: { type: "number" },
      supports_usdc: { type: "boolean" },
      base_locked: { type: "boolean" },
      public_schema: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["price_per_call_cents", "supports_usdc", "base_locked", "public_schema", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    price_per_call_cents: 2,
    supports_usdc: true,
    base_locked: true,
    public_schema: true,
    checks: [
      { check: "usdc_pricing", pass: true, note: "priced in USDC - the vault rail settles in USDC, so no quoting or FX work is needed to list" },
      { check: "not_base_locked", pass: false, note: "challenge and settlement hard-locked to Base URLs - Sui's catalog pays on Sui, so a Base-locked envelope fails there; the fix is a chain parameter in the challenge, not a new API" },
      { check: "price_fits_per_payment_cap", pass: true, note: "$0.02 per call - sits inside typical vault per-payment caps, so agents can call it repeatedly without hitting the ceiling" },
      { check: "public_input_schema", pass: true, note: "public input schema in the API spec - catalogs list services machine-readably, and agents validate arguments against the schema before paying" },
    ],
    verdict: "adapt_first",
    money_note: "3 of 4 catalog requirements met - the Sui vault pays USDC per call under per-payment caps and needs a machine-readable contract, and the failing checks block listing rather than degrade it",
    action: "close the failing checks in order: USDC pricing, chain-parameter challenge, per-call price inside caps, public input schema - then submit",
    headline: "Sui catalog fit: USDC yes, base-locked yes, $0.02/call, schema public - verdict adapt_first",
    formula_note: "news anchor (Sui Agent Payments, public beta 2026-12-17): x402 on Sui Mainnet - 50+ catalog API services, users deposit USDC into a self-custodied vault with total budget, per-payment cap and expiration, agents pay per call with onchain receipts, harness connects via MCP server. verdict priority: sui_catalog_ready (4/4), adapt_first (2-3/4), base_only_fine (0-1/4).",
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
    const usdc = num("supports_usdc", { int: true, min: 0, max: 1 });
    if (!usdc.ok) return usdc;
    const locked = num("base_locked", { int: true, min: 0, max: 1 });
    if (!locked.ok) return locked;
    const price = num("price_per_call_cents", { int: true, min: 1, max: 100000 });
    if (!price.ok) return price;
    const schema = num("public_schema", { int: true, min: 0, max: 1 });
    if (!schema.ok) return schema;
    return { ok: true, value: { supports_usdc: usdc.n, base_locked: locked.n, price_per_call_cents: price.n, public_schema: schema.n } };
  },
  run(v) {
    return suiVaultFit(v);
  },
};
