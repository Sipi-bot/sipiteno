// x402-price-cap-fit: does your paid endpoint price sit inside the caps
// agent clients actually enforce? The official x402 client caps a single
// payment at $1 by default, Stripe MPP card payments have a $0.50 minimum
// and MPP sessions settle in whole cents (sub-cent remainders forfeited).
// Fresh evidence (x402 Daily episode 23, 2026-12-16): The Pillar ran an
// x402 checkout since 2026-10-19 with a $4 cheapest slot - ZERO payments
// by 2026-12-15, while its MCP server took 1,371 requests in one day.
// Traffic arrived on the tools surface, the default-cap price wall and the
// settle-driven catalog loop ate the conversion. This tool grades a price
// against the caps and the traffic pattern so sellers fix the wall before
// another two months pass. Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep.

const round2 = (n) => Math.round(n * 100) / 100;
const CLIENT_DEFAULT_CAP_USD = 1;
const MPP_CARD_MIN_USD = 0.5;
const MPP_SETTLE_MIN_USD = 0.01;

function priceCapFit(v) {
  const within_cap = v.price_usd <= CLIENT_DEFAULT_CAP_USD;
  const card_payable = v.price_usd >= MPP_CARD_MIN_USD;
  const sub_cent_settle = v.price_usd < MPP_SETTLE_MIN_USD;

  const checks = [
    {
      check: "client_default_cap_1usd",
      pass: within_cap,
      note: within_cap
        ? "price is inside the official x402 client default cap of $1 per payment - a default-configured agent can pay it"
        : `price $${v.price_usd} exceeds the official x402 client default cap of $1 - a default-configured agent reads the terms and stops (The Pillar case: $4 slot, zero payments in two months)`,
    },
    {
      check: "mpp_card_minimum_0_50",
      pass: card_payable,
      note: card_payable
        ? "price clears the $0.50 Stripe MPP card minimum, so card-funded agents can pay it too"
        : "price is under the $0.50 Stripe MPP card minimum - only stablecoin wallets can pay it, card rails are closed",
    },
    {
      check: "mpp_whole_cent_settlement",
      pass: !sub_cent_settle,
      note: sub_cent_settle
        ? "MPP sessions settle in whole cents - a sub-cent price bills as $0.01 and the remainder is forfeited, so price at $0.01 minimum"
        : "price is at or above the $0.01 whole-cent MPP settlement floor - no rounding loss",
    },
    {
      check: "discovery_loop",
      pass: !(v.mcp_calls_30d >= 50 && v.paid_calls_30d === 0),
      note:
        v.mcp_calls_30d >= 50 && v.paid_calls_30d === 0
          ? `discovery loop detected: ${v.mcp_calls_30d} MCP/tool calls in 30 days but zero paid calls - agents find the tools surface but nothing routes them to checkout (catalog indexing is settle-driven: no payment, no listing, no payment)`
          : "traffic-to-checkout pattern shows no discovery loop",
    },
    {
      check: "demand_exists",
      pass: v.mcp_calls_30d >= 10,
      note:
        v.mcp_calls_30d < 10
          ? "under 10 tool-surface calls in 30 days - demand does not exist yet, so price changes cannot be judged"
          : "enough tool-surface traffic to judge price fit",
    },
  ];

  let verdict, money_note, action;
  if (v.mcp_calls_30d >= 50 && v.paid_calls_30d === 0) {
    verdict = "discovery_loop";
    money_note = `Discovery loop: ${v.mcp_calls_30d} agents reached your tools surface in 30 days and not one paid - they found the tools, then hit the wall between tools surface and checkout${within_cap ? "" : ` and your $${v.price_usd} price sits above the $1 default client cap like The Pillar's $4 slot did`}`;
    action = within_cap
      ? "cross-link every MCP tools/list entry and catalog description to the exact paid checkout terms, and make sure a facilitator has processed at least one payment so the Coinbase catalog lists you - the catalog only learns a service exists when money moves"
      : `bring the entry price under the $1 default client cap (split the job into sub-$1 calls or advertise an upto/session scheme), cross-link the tools surface to checkout, and land one settled payment to enter the catalog - no payment means no listing means no payment`;
  } else if (!within_cap) {
    verdict = "above_default_cap";
    money_note = `Price $${v.price_usd} is above the official x402 client default cap of $1 - every default-configured agent stops at the terms, which is exactly how The Pillar held a live checkout for two months at zero sales with a $4 slot`;
    action = "either split the job into sub-$1 per-call units, publish an upto or session-based scheme for bigger jobs, or document the client override - and keep a sub-$1 entry call as the discovery path";
  } else if (v.mcp_calls_30d < 10) {
    verdict = "no_demand_yet";
    money_note = "Price fits the caps, but under 10 tool-surface calls in 30 days means the market has not arrived yet - pricing verdicts need demand first";
    action = "fix distribution before pricing: more catalog listings, an MCP tools/list entry, and llms.txt presence, then re-run this check at 50+ calls";
  } else {
    verdict = "cap_compliant";
    money_note = `Price $${v.price_usd} sits inside the $1 default client cap${card_payable ? " and above the $0.50 MPP card minimum, so both wallet and card agents can pay" : " - note it is under the $0.50 MPP card minimum, so only stablecoin wallets can pay it"}${sub_cent_settle ? ", and it is under the $0.01 whole-cent settlement floor" : ""}`;
    action = card_payable
      ? "no cap action needed - keep monitoring client defaults, they are set by SDK maintainers and can move"
      : "keep the stablecoin entry price, or add a $0.50+ tier if you want card-funded agents included";
  }

  const headline = `Price cap fit: $${v.price_usd} vs $1 default client cap (${within_cap ? "inside" : "ABOVE"}), card ${card_payable ? "ok" : "closed"}, ${v.mcp_calls_30d} tool calls / ${v.paid_calls_30d} paid in 30d - verdict ${verdict}`;

  return {
    price_usd: round2(v.price_usd),
    within_client_default_cap: within_cap,
    client_default_cap_usd: CLIENT_DEFAULT_CAP_USD,
    mpp_card_payable: card_payable,
    mpp_card_min_usd: MPP_CARD_MIN_USD,
    effective_min_charge_usd: MPP_SETTLE_MIN_USD,
    discovery_loop_detected: v.mcp_calls_30d >= 50 && v.paid_calls_30d === 0,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note:
      "client_default_cap passes when price_usd <= 1 (official x402 client caps a single payment at $1 unless the developer overrides); mpp_card passes when price_usd >= 0.50 (Stripe MPP Shared Payment Tokens card minimum); whole-cent settlement floors effective charges at $0.01 with sub-cent remainder forfeited; discovery_loop is mcp_calls_30d >= 50 with paid_calls_30d = 0 (evidence: The Pillar, live since 2026-10-19, $4 slot, zero payments by 2026-12-15, 1,371 MCP calls in one day, absent from the 51,556-endpoint Coinbase catalog because indexing is settle-driven); verdicts in priority order: discovery_loop, above_default_cap, no_demand_yet (mcp_calls_30d < 10), cap_compliant.",
  };
}

export const x402PriceCapFitTool = {
  slug: "x402-price-cap-fit",
  path: "/api/x402/x402-price-cap-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Price Cap Fit",
  tags: ["x402", "pricing", "apis"],
  description:
    "x402-price-cap-fit: agent clients silently cap what they will pay - the official x402 client stops at $1 per payment by default, Stripe MPP cards need $0.50 minimum, and a live checkout with a $4 slot took ZERO payments in two months while its MCP server got 1,371 calls a day. Send your price and 30-day traffic and get the cap verdict plus the fix: split, upto scheme, or checkout cross-link. Send price_usd=, mcp_calls_30d=, paid_calls_30d=, catalog_listings=. $0.002 on Base.",
  params: {
    price_usd: { description: "your paid endpoint price per call, USD, required" },
    mcp_calls_30d: { description: "calls to your MCP or tools surface in the last 30 days, integer, required" },
    paid_calls_30d: { description: "paid (settled) calls in the last 30 days, integer, required" },
    catalog_listings: { description: "how many agent catalogs currently list this endpoint, integer, required" },
  },
  required: ["price_usd", "mcp_calls_30d", "paid_calls_30d", "catalog_listings"],
  exampleQuery: {
    price_usd: "4",
    mcp_calls_30d: "1400",
    paid_calls_30d: "0",
    catalog_listings: "0",
  },
  outputSchema: {
    type: "object",
    properties: {
      price_usd: { type: "number" },
      within_client_default_cap: { type: "boolean" },
      client_default_cap_usd: { type: "number" },
      mpp_card_payable: { type: "boolean" },
      mpp_card_min_usd: { type: "number" },
      effective_min_charge_usd: { type: "number" },
      discovery_loop_detected: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: [
      "price_usd",
      "within_client_default_cap",
      "client_default_cap_usd",
      "mpp_card_payable",
      "mpp_card_min_usd",
      "effective_min_charge_usd",
      "discovery_loop_detected",
      "checks",
      "verdict",
      "money_note",
      "action",
      "headline",
      "formula_note",
    ],
  },
  outputExample: {
    price_usd: 4,
    within_client_default_cap: false,
    client_default_cap_usd: 1,
    mpp_card_payable: true,
    mpp_card_min_usd: 0.5,
    effective_min_charge_usd: 0.01,
    discovery_loop_detected: true,
    checks: [
      {
        check: "client_default_cap_1usd",
        pass: false,
        note: "price $4 exceeds the official x402 client default cap of $1 - a default-configured agent reads the terms and stops (The Pillar case: $4 slot, zero payments in two months)",
      },
      {
        check: "mpp_card_minimum_0_50",
        pass: true,
        note: "price clears the $0.50 Stripe MPP card minimum, so card-funded agents can pay it too",
      },
      {
        check: "mpp_whole_cent_settlement",
        pass: true,
        note: "price is at or above the $0.01 whole-cent MPP settlement floor - no rounding loss",
      },
      {
        check: "discovery_loop",
        pass: false,
        note: "discovery loop detected: 1400 MCP/tool calls in 30 days but zero paid calls - agents find the tools surface but nothing routes them to checkout (catalog indexing is settle-driven: no payment, no listing, no payment)",
      },
      {
        check: "demand_exists",
        pass: true,
        note: "enough tool-surface traffic to judge price fit",
      },
    ],
    verdict: "discovery_loop",
    money_note:
      "Discovery loop: 1400 agents reached your tools surface in 30 days and not one paid - they found the tools, then hit the wall between tools surface and checkout and your $4 price sits above the $1 default client cap like The Pillar's $4 slot did",
    action:
      "bring the entry price under the $1 default client cap (split the job into sub-$1 calls or advertise an upto/session scheme), cross-link the tools surface to checkout, and land one settled payment to enter the catalog - no payment means no listing means no payment",
    headline:
      "Price cap fit: $4 vs $1 default client cap (ABOVE), card ok, 1400 tool calls / 0 paid in 30d - verdict discovery_loop",
    formula_note:
      "client_default_cap passes when price_usd <= 1 (official x402 client caps a single payment at $1 unless the developer overrides); mpp_card passes when price_usd >= 0.50 (Stripe MPP Shared Payment Tokens card minimum); whole-cent settlement floors effective charges at $0.01 with sub-cent remainder forfeited; discovery_loop is mcp_calls_30d >= 50 with paid_calls_30d = 0 (evidence: The Pillar, live since 2026-10-19, $4 slot, zero payments by 2026-12-15, 1,371 MCP calls in one day, absent from the 51,556-endpoint Coinbase catalog because indexing is settle-driven); verdicts in priority order: discovery_loop, above_default_cap, no_demand_yet (mcp_calls_30d < 10), cap_compliant.",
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
    const price = num("price_usd", { min: 0.0001, max: 1000 });
    if (!price.ok) return price;
    const mcp = num("mcp_calls_30d", { int: true, min: 0, max: 100000000 });
    if (!mcp.ok) return mcp;
    const paid = num("paid_calls_30d", { int: true, min: 0, max: 100000000 });
    if (!paid.ok) return paid;
    const listings = num("catalog_listings", { int: true, min: 0, max: 200 });
    if (!listings.ok) return listings;
    return {
      ok: true,
      value: {
        price_usd: price.n,
        mcp_calls_30d: mcp.n,
        paid_calls_30d: paid.n,
        catalog_listings: listings.n,
      },
    };
  },
  run(v) {
    return priceCapFit(v);
  },
};
