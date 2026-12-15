// x402-chain-price-fit: will your x402 price actually work on the chain you
// picked? Cardano's min-UTxO and network fees eat micro prices alive; Base and
// Solana price clean at $0.002. Send price_usd (+ optional bundle size and
// chain) and get fit / bundle_required with the math to fix it. Charged $0.002
// when the verdict resolves.
//
// Facts baked in from Dec 2026 news (constants, cite as of 2026-12-15):
// - CARDANO: min UTxO output approx 1 ADA for a typical payment output
//   (CIP-55 rule: serialised size + 160 bytes, at 4310 lovelaces per byte);
//   network fee approx 155381 lovelaces + 44 lovelaces/byte, i.e. roughly
//   0.168 ADA for a small payment tx. At an assumed ADA_USD = 0.60 that is
//   ~17% of a 1 ADA (=$0.60) payment and ~2% at 10 ADA ($6.00).
// - BASE: micro-friendly (our median catalog listing is $0.002); USDC has 6
//   decimals and EIP-3009 gasless transfers, so the seller fee share is ~0.
// - SOLANA: x402 exact scheme with splits is live in SDK 2.33.0, lamport-level
//   pricing is fine, buyer-side fees, so fee share ~0.

// ADA/USD assumption used for all Cardano math (generated_at 2026-12-15).
const ADA_USD = 0.6;

// Small-payment Cardano tx cost: ~155381 lovelaces base + 44/byte ≈ 0.168 ADA.
const CARDANO_FEE_ADA = 0.168;

// CIP-55 min-UTxO headroom: treat below ~1.1 ADA gross as dust (min output is
// ~1 ADA, so a payment must clear it with margin).
const MIN_UTXO_ADA = 1.1;

// Bundle target: ~10 ADA-equivalent gross keeps the fee share <= ~2%.
const TARGET_ADA = 10;

// Facts snapshot date; also the default checked_at so runs are deterministic.
const GENERATED_AT = "2026-12-15";

const CHAINS = ["base", "cardano", "solana", "all"];

const r6 = (x) => Math.round(x * 1e6) / 1e6;

export const chainPriceFitTool = {
  slug: "x402-chain-price-fit",
  path: "/api/x402/x402-chain-price-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Chain Price Fit",
  tags: ["x402", "pricing", "chains", "cardano", "sellers"],
  description:
    "x402-chain-price-fit: Will your x402 price survive the chain you picked? Send price_usd, a bundle size (items) and chain (base, cardano, solana or all) and get a verdict: fit or bundle_required, with fee share percent, ADA equivalent and a concrete fix - bundle items to ~10 ADA gross for a ~2% fee, or move to a stablecoin-friendly chain. Cardano min-UTxO and network fees baked in. $0.002 USDC on Base. Free preview at /api/x402/x402-chain-price-fit-preview.",
  params: {
    price_usd: { description: "Your unit price in USD, e.g. 0.50 (0 < price <= 1000)" },
    chain: { description: "base (default) | cardano | solana | all" },
    items: { description: "Optional bundle size, integer >= 1, default 1" },
  },
  required: ["price_usd"],
  exampleQuery: { price_usd: "7", chain: "cardano", items: "1" },
  outputSchema: {
    type: "object",
    properties: { price_usd: { type: "number" }, items: { type: "number" }, effective_price_usd: { type: "number" }, chain: { type: "string" }, verdict: { type: "string" }, fee_share_pct: { type: ["number", "null"] }, ada_equivalent: { type: ["number", "null"] }, suggestion: { type: "string" }, checked_at: { type: "string" }, chains: { type: "array" } },
    required: ["verdict", "fee_share_pct", "suggestion"],
  },
  outputExample: {
    price_usd: 7,
    items: 1,
    effective_price_usd: 7,
    chain: "cardano",
    verdict: "fit",
    fee_share_pct: 1.44,
    ada_equivalent: 11.666667,
    suggestion: "Fits on Cardano: $7 is ~11.666667 ADA, network fee ~0.168 ADA = 1.44% of gross. Cardano fees (155381 lovelaces + 44/byte) only bite below ~10 ADA gross.",
    checked_at: GENERATED_AT,
  },
  validate(q) {
    const rawPrice = q?.price_usd;
    if (rawPrice == null || String(rawPrice).trim() === "") return { ok: false, error: "PRICE_USD_REQUIRED", hint: "a unit price in USD, 0 < price <= 1000" };
    const price = Number(String(rawPrice).trim().replace(/^\$/, ""));
    if (!Number.isFinite(price) || price <= 0 || price > 1000) return { ok: false, error: "PRICE_USD_INVALID (POSITIVE, <= 1000)", hint: "e.g. 0.50" };
    let items = 1;
    if (q?.items != null && String(q.items).trim() !== "") {
      items = Number(String(q.items).trim());
      if (!Number.isInteger(items) || items < 1) return { ok: false, error: "ITEMS_INVALID (INTEGER >= 1)", hint: "bundle size, e.g. 3" };
    }
    let chain = "base";
    if (q?.chain != null && String(q.chain).trim() !== "") {
      chain = String(q.chain).trim().toLowerCase();
      if (!CHAINS.includes(chain)) return { ok: false, error: "CHAIN_INVALID (base | cardano | solana | all)", hint: "one of base, cardano, solana, all" };
    }
    return { ok: true, value: { price_usd: price, items, chain } };
  },
  async run(v, { now } = {}) {
    const checked_at = typeof now === "string" ? now : GENERATED_AT;
    const effective = r6(v.price_usd * v.items);

    const chainVerdict = (chain) => {
      if (chain === "cardano") {
        const ada = r6(effective / ADA_USD);
        const share = r6((CARDANO_FEE_ADA / ada) * 100);
        if (ada < MIN_UTXO_ADA || share > 2) {
          const needUsd = r6(TARGET_ADA * ADA_USD);
          const bundleTo = Math.max(1, Math.ceil((needUsd / v.price_usd) - v.items));
          return {
            chain,
            verdict: "bundle_required",
            fee_share_pct: share,
            ada_equivalent: ada,
            suggestion: "Cardano min-UTxO (~1 ADA, CIP-55) and network fee (~0.168 ADA = 155381 lovelaces + 44/byte) eat this price: $" + effective + " is only " + ada + " ADA (" + share + "% fee share). bundle " + bundleTo + " more item(s) into one purchase so gross >= ~" + needUsd + " USD (~" + TARGET_ADA + " ADA) for a <=2% fee share, or price on a stablecoin-friendly chain like Base.",
          };
        }
        return {
          chain,
          verdict: "fit",
          fee_share_pct: share,
          ada_equivalent: ada,
          suggestion: "Fits on Cardano: $" + effective + " is ~" + ada + " ADA, network fee ~0.168 ADA = " + share + "% of gross. Cardano fees (155381 lovelaces + 44/byte) only bite below ~" + TARGET_ADA + " ADA gross.",
        };
      }
      if (chain === "base") {
        return {
          chain,
          verdict: "fit",
          fee_share_pct: 0,
          ada_equivalent: null,
          suggestion: "Fits on Base: micro prices are the norm here (our median listing is $0.002), USDC has 6 decimals and EIP-3009 transfers are gasless, so the fee share on your $" + effective + " is ~0%.",
        };
      }
      if (chain === "solana") {
        return {
          chain,
          verdict: "fit",
          fee_share_pct: 0,
          ada_equivalent: null,
          suggestion: "Fits on Solana: the x402 exact scheme with splits (SDK 2.33.0) handles lamport-level pricing, so $" + effective + " works and fees are paid by the buyer - fee share ~0%.",
        };
      }
      return { chain, verdict: "chain_not_supported", fee_share_pct: null, ada_equivalent: null, suggestion: "Chain not supported. Pick base, cardano or solana, or chain=all to compare all three." };
    };

    if (v.chain === "all") {
      const chains = ["base", "cardano", "solana"].map(chainVerdict);
      const worst = chains.some((c) => c.verdict === "bundle_required") ? "bundle_required" : "fit";
      return {
        ok: true,
        result: {
          price_usd: v.price_usd,
          items: v.items,
          effective_price_usd: effective,
          chain: "all",
          verdict: worst,
          fee_share_pct: null,
          ada_equivalent: null,
          suggestion: "Per-chain verdicts below. Cardano is the only chain that punishes micro prices; base and solana fit at any price.",
          checked_at,
          chains,
        },
      };
    }

    const c = chainVerdict(v.chain);
    return {
      ok: true,
      result: {
        price_usd: v.price_usd,
        items: v.items,
        effective_price_usd: effective,
        chain: c.chain,
        verdict: c.verdict,
        fee_share_pct: c.fee_share_pct,
        ada_equivalent: c.ada_equivalent,
        suggestion: c.suggestion,
        checked_at,
      },
    };
  },
};
