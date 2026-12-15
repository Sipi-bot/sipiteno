// x402-chain-coverage-cost: which chain should your paid agent API settle on?
// Per-chain settlement cost and finality from a fixed coverage table
// (base, solana, polygon, arbitrum, bnb, avalanche, sei, cardano), returning
// base_optimal / near_base / costly_chain.

const CHAINS = {
  base: { settle_fee_usd: 0.000002, finality_s: 2, usdc_native: true },
  solana: { settle_fee_usd: 0.000005, finality_s: 13, usdc_native: true },
  polygon: { settle_fee_usd: 0.000004, finality_s: 30, usdc_native: true },
  arbitrum: { settle_fee_usd: 0.000003, finality_s: 8, usdc_native: true },
  bnb: { settle_fee_usd: 0.000003, finality_s: 3, usdc_native: true },
  avalanche: { settle_fee_usd: 0.000004, finality_s: 2, usdc_native: true },
  sei: { settle_fee_usd: 0.000002, finality_s: 2, usdc_native: true },
  cardano: { settle_fee_usd: 0.0001, finality_s: 120, usdc_native: false },
};

const round2 = (n) => Math.round(n * 100) / 100;
const round6 = (n) => Math.round(n * 1000000) / 1000000;

function chainCoverage(v) {
  const chain = CHAINS[v.chain];
  const base = CHAINS.base;
  const monthly_settle_cost_usd = round6(v.calls_monthly * chain.settle_fee_usd);
  const base_monthly_cost_usd = round6(v.calls_monthly * base.settle_fee_usd);
  const cost_ratio = round2(chain.settle_fee_usd / base.settle_fee_usd);
  let verdict;
  if (v.chain === "base") verdict = "base_optimal";
  else if (cost_ratio <= 2.5 && chain.usdc_native) verdict = "near_base";
  else verdict = "costly_chain";
  const copy = {
    base_optimal: {
      money_note: "chain: you are already on the chain that carries about 90 percent of x402 volume - agents find you because the facilitators are here",
      action: "no action needed; keep price and settlement on Base",
    },
    near_base: {
      money_note: "chain: settlement cost is close to Base and USDC settles native, but agent discovery still concentrates on Base",
      action: "mirror a second price on Base if your current chain shows zero agent traffic for two weeks",
    },
    costly_chain: {
      money_note: "chain: this chain costs more per settlement and either lacks native USDC or finality that agents wait on",
      action: `keep discovery on Base and settle there - ${v.chain} adds ${cost_ratio}x settlement cost per call with no extra agent demand`,
    },
  };
  const headline = `${verdict}: ${v.chain} settles at ${chain.settle_fee_usd} USD per call (${cost_ratio}x Base, ${chain.finality_s}s finality) - ${monthly_settle_cost_usd} USD/month on ${v.calls_monthly.toLocaleString("en-US")} calls`;
  return {
    chain: v.chain,
    settle_fee_usd: chain.settle_fee_usd,
    finality_s: chain.finality_s,
    usdc_native: chain.usdc_native,
    cost_ratio_vs_base: cost_ratio,
    monthly_settle_cost_usd,
    base_monthly_cost_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const chainCoverageTool = {
  slug: "x402-chain-coverage-cost",
  path: "/api/x402/x402-chain-coverage-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Chain Coverage Cost",
  tags: ["agent-tools", "payments", "infra"],
  description:
    "x402-chain-coverage-cost: which chain should your paid agent API settle on? Per-chain settlement cost and finality from a fixed coverage table (base, solana, polygon, arbitrum, bnb, avalanche, sei, cardano), returning base_optimal / near_base / costly_chain. Params: chain=, calls_monthly= (required). Deterministic math, no account, $0.002 on Base.",
  params: {
    chain: { description: "settlement chain name, required (base, solana, polygon, arbitrum, bnb, avalanche, sei, cardano)" },
    calls_monthly: { description: "paid calls per month, required" },
  },
  required: ["chain", "calls_monthly"],
  exampleQuery: {
    chain: "cardano",
    calls_monthly: "100000",
  },
  outputSchema: { type: "object", properties: { chain: { type: "string" }, settle_fee_usd: { type: "number" }, finality_s: { type: "number" }, usdc_native: { type: "boolean" }, cost_ratio_vs_base: { type: "number" }, monthly_settle_cost_usd: { type: "number" }, base_monthly_cost_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "monthly_settle_cost_usd"] },
  outputExample: {
    chain: "cardano",
    settle_fee_usd: 0.0001,
    finality_s: 120,
    usdc_native: false,
    cost_ratio_vs_base: 50,
    monthly_settle_cost_usd: 10,
    base_monthly_cost_usd: 0.2,
    verdict: "costly_chain",
    money_note: "chain: this chain costs more per settlement and either lacks native USDC or finality that agents wait on",
    headline: "costly_chain: cardano settles at 0.0001 USD per call (50x Base, 120s finality) - 10 USD/month on 100,000 calls",
    action: "keep discovery on Base and settle there - cardano adds 50x settlement cost per call with no extra agent demand",
  },
  validate(q) {
    const chain = String(q?.chain || "").trim().toLowerCase();
    if (!CHAINS[chain]) return { ok: false, error: "CHAIN_INVALID (one of: base, solana, polygon, arbitrum, bnb, avalanche, sei, cardano)" };
    const calls_monthly = Number(q?.calls_monthly);
    if (!Number.isFinite(calls_monthly) || calls_monthly < 1) return { ok: false, error: "CALLS_MONTHLY_INVALID (number >= 1)" };
    return { ok: true, value: { chain, calls_monthly } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return chainCoverage(w.value);
  },
};

export default chainCoverageTool;
