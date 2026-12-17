// x402-storefront-vs-domain-fit: no-code agent storefront or your own domain storefront?
// News (2026-12-16, Xona Agent): Xona Merchant launched no-code storefronts
// for AI agents - tell the assistant what you sell (API, file, notes), it
// drafts the listing, you set the price, purchases settle in USDC via PayAI
// Network on Solana straight to the seller's wallet. Selling to agents no
// longer requires a server or payment code, but the listing lives on someone
// else's domain with someone else's receipts.
// This tool grades storefront choice for an agent-facing seller.
// Deterministic, offline, no network.
// News -> product lane from the 17 Dec 2026 agentic-economy sweep (sweep g).

const NEWS_ANCHORS = "news anchor (Xona Merchant, launched 2026-12-16): no-code storefronts for AI agents - describe what you sell, the assistant drafts the listing, purchases price and settle in USDC through PayAI Network on Solana directly to the seller's wallet; no server, no payment code, but the listing lives on the storefront's domain";

function storefrontDomainFit(v) {
  const scale = v.listing_count >= 20;
  const brand = v.brand_control_needed === 1;
  const receipts = v.own_receipts_needed === 1;
  const speed = v.speed_over_control === 1;

  const checks = [
    {
      check: "catalog_scale",
      pass: scale,
      note: scale
        ? `${v.listing_count} listings - third-party storefront drafting does not scale to this catalog, a domain storefront generates listings programmatically`
        : `only ${v.listing_count} listings - a no-code storefront handles this without building anything`,
    },
    {
      check: "brand_control",
      pass: !brand,
      note: brand
        ? "buyers must associate the tool with your brand - storefront listings sit under the storefront's domain and name"
        : "brand association is secondary at this stage - the storefront's name works as a trust proxy",
    },
    {
      check: "receipt_ownership",
      pass: !receipts,
      note: receipts
        ? "you need your own receipts and settlement records (accounting, disputes, buyer re-verification) - storefront receipts belong to the storefront"
        : "storefront-issued receipts and settlement records cover current needs",
    },
    {
      check: "speed_vs_control",
      pass: speed,
      note: speed
        ? "getting listed today beats owning the surface - no-code storefront is the fastest path to a live agent-buyable listing"
        : "control matters more than speed here - a domain storefront is the form factor that survives channel changes",
    },
  ];

  let verdict, money_note, action;
  if (!scale && !brand && !receipts && speed) {
    verdict = "no_code_storefront";
    money_note = `${v.listing_count} listings, no brand or receipt constraints - Xona Merchant-style no-code storefronts (16 Dec) put an agent-buyable listing live in minutes with USDC settling straight to your wallet; own-domain effort buys nothing at this scale`;
    action = "list on the no-code storefront now, and treat it as a test of agent demand before investing in your own storefront";
  } else if (scale && (brand || receipts)) {
    verdict = "domain_storefront";
    money_note = `${v.listing_count} listings with ${brand ? "brand" : "receipt"} requirements - programmatic listings on your own domain survive storefront policy changes, keep your receipts, and let buyers verify the seller identity directly`;
    action = "run your own domain storefront with machine-readable catalog, 402 challenges and your own receipts; syndicate to storefronts as distribution, never as the primary surface";
  } else {
    verdict = "hybrid_both";
    money_note = "mixed profile - the storefront is the fast demand probe while your own domain keeps the receipts and the seller identity; the two do not conflict";
    action = "list on the storefront for discovery and keep the domain storefront as the system of record - compare conversion between the two surfaces after 30 days";
  }

  const headline = `storefront fit: ${v.listing_count} listings, brand ${brand ? "needed" : "not needed"}, receipts ${receipts ? "needed" : "not needed"} - verdict ${verdict}`;

  return {
    listing_count: v.listing_count,
    brand_control_needed: brand,
    own_receipts_needed: receipts,
    speed_over_control: speed,
    checks,
    verdict,
    money_note,
    action,
    headline,
    formula_note: `${NEWS_ANCHORS}. verdict priority: no_code_storefront (few listings, no brand or receipt needs, speed first), domain_storefront (scale plus brand or receipt ownership), hybrid_both (mixed profile).`,
  };
}

export const x402StorefrontVsDomainFitTool = {
  slug: "x402-storefront-vs-domain-fit",
  path: "/api/x402/x402-storefront-vs-domain-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Storefront vs Domain Fit",
  tags: ["x402", "distribution", "apis"],
  description: "Use when you need to choose between a no-code agent storefront and your own domain storefront - Xona Merchant (16 Dec) lists APIs, files or notes for AI agents, zero code, USDC via PayAI Network, but listings live on the storefront's domain, so catalog scale, brand needs and receipt ownership decide the surface. Send listing_count=, brand_control_needed=, own_receipts_needed=, speed_over_control= to x402-storefront-vs-domain-fit. $0.002 on Base.",
  params: {
    listing_count: { description: "number of listings you intend to sell, integer, required" },
    brand_control_needed: { description: "1 if buyers must associate the tool with your brand, else 0, required" },
    own_receipts_needed: { description: "1 if you need your own receipts and settlement records, else 0, required" },
    speed_over_control: { description: "1 if listing today matters more than owning the surface, else 0, required" },
  },
  required: ["listing_count", "brand_control_needed", "own_receipts_needed", "speed_over_control"],
  exampleQuery: {
    listing_count: "3",
    brand_control_needed: "0",
    own_receipts_needed: "0",
    speed_over_control: "1",
  },
  outputSchema: {
    type: "object",
    properties: {
      listing_count: { type: "number" },
      brand_control_needed: { type: "boolean" },
      own_receipts_needed: { type: "boolean" },
      speed_over_control: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      verdict: { type: "string" },
      money_note: { type: "string" },
      action: { type: "string" },
      headline: { type: "string" },
      formula_note: { type: "string" },
    },
    required: ["listing_count", "brand_control_needed", "own_receipts_needed", "speed_over_control", "checks", "verdict", "money_note", "action", "headline", "formula_note"],
  },
  outputExample: {
    listing_count: 3,
    brand_control_needed: false,
    own_receipts_needed: false,
    speed_over_control: true,
    checks: [
      { check: "catalog_scale", pass: false, note: "only 3 listings - a no-code storefront handles this without building anything" },
      { check: "brand_control", pass: true, note: "brand association is secondary at this stage - the storefront's name works as a trust proxy" },
      { check: "receipt_ownership", pass: true, note: "storefront-issued receipts and settlement records cover current needs" },
      { check: "speed_vs_control", pass: true, note: "getting listed today beats owning the surface - no-code storefront is the fastest path to a live agent-buyable listing" },
    ],
    verdict: "no_code_storefront",
    money_note: "3 listings, no brand or receipt constraints - Xona Merchant-style no-code storefronts (16 Dec) put an agent-buyable listing live in minutes with USDC settling straight to your wallet; own-domain effort buys nothing at this scale",
    action: "list on the no-code storefront now, and treat it as a test of agent demand before investing in your own storefront",
    headline: "storefront fit: 3 listings, brand not needed, receipts not needed - verdict no_code_storefront",
    formula_note: "news anchor (Xona Merchant, launched 2026-12-16): no-code storefronts for AI agents - describe what you sell, the assistant drafts the listing, purchases price and settle in USDC through PayAI Network on Solana directly to the seller's wallet; no server, no payment code, but the listing lives on the storefront's domain. verdict priority: no_code_storefront (few listings, no brand or receipt needs, speed first), domain_storefront (scale plus brand or receipt ownership), hybrid_both (mixed profile).",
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
    const count = num("listing_count", { int: true, min: 0, max: 1000000 });
    if (!count.ok) return count;
    const brand = num("brand_control_needed", { int: true, min: 0, max: 1 });
    if (!brand.ok) return brand;
    const rec = num("own_receipts_needed", { int: true, min: 0, max: 1 });
    if (!rec.ok) return rec;
    const speed = num("speed_over_control", { int: true, min: 0, max: 1 });
    if (!speed.ok) return speed;
    return { ok: true, value: { listing_count: count.n, brand_control_needed: brand.n, own_receipts_needed: rec.n, speed_over_control: speed.n } };
  },
  run(v) {
    return storefrontDomainFit(v);
  },
};
