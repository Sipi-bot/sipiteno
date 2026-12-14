// Swap Quote: per-call Uniswap V3 swap quotes on Base via QuoterV2, keyless read-only RPC.
// Supports ETH/USDC symbols and arbitrary token addresses with optional decimals.
// Charged only when at least one fee-tier pool returns a quote.

const QUOTER = "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a"; // Uniswap V3 QuoterV2 on Base
const TOKENS = {
  eth: { address: "0x4200000000000000000000000000000000000006", decimals: 18, name: "Ether (WETH on Base)" },
  usdc: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6, name: "USD Coin" },
};
const FEE_TIERS = [500, 3000, 10000];
const QUOTER_ABI = [{ type: "function", name: "quoteExactInputSingle", stateMutability: "nonpayable", inputs: [{ name: "p", type: "tuple", components: [{ name: "tokenIn", type: "address" }, { name: "tokenOut", type: "address" }, { name: "amountIn", type: "uint256" }, { name: "fee", type: "uint24" }, { name: "sqrtPriceLimitX96", type: "uint160" }] }], outputs: [] }];

function resolveToken(spec) {
  const s = String(spec ?? "").trim();
  if (TOKENS[s.toLowerCase()]) return { ...TOKENS[s.toLowerCase()], spec: s.toLowerCase() };
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    let addr;
    try { addr = getAddress_(s); } catch { addr = null; }
    if (addr) return { address: addr, decimals: null, name: null, spec: s };
  }
  return null;
}
// lazy import helper so module can be imported in plain node -e
import { getAddress as getAddress_ } from "viem";

function wordsFromHex(hex) {
  const out = [];
  for (let i = 2; i + 64 <= hex.length; i += 64) out.push(BigInt("0x" + hex.slice(i, i + 64)));
  return out;
}

export const swapQuoteTool = {
  slug: "swap-quote",
  path: "/api/x402/swap-quote",
  priceAtomic: 4000,
  priceLabel: "0.004",
  serviceName: "Sipiteno Swap Quote",
  tags: ["swap", "swap-quote", "uniswap", "dex", "crypto", "trading", "agents"],
  description:
    "Per-call Uniswap V3 swap quote on Base: best output amount for one swap across fee tiers, with the effective unit price and gas estimate, straight from the on-chain QuoterV2 read call. Keyless. Supports ETH and USDC by symbol, or any token address with its decimals. Charged only when a pool quotes. $0.004 USDC on Base. Free preview at /api/x402/swap-quote-preview.",
  params: {
    from: { description: "Token to sell: eth, usdc, or 0x address" },
    to: { description: "Token to buy: eth, usdc, or 0x address" },
    amount: { description: "Amount of the from-token to sell, human units (e.g. 0.01)" },
    from_decimals: { description: "Decimals for a from-token given as address (default 18)" },
    to_decimals: { description: "Decimals for a to-token given as address (default 18)" },
  },
  required: ["from", "to", "amount"],
  exampleQuery: { from: "eth", to: "usdc", amount: "0.01" },
  outputSchema: {
    type: "object",
    properties: { best: { type: "object" }, quotes: { type: "array" }, "from": { "type": "string" }, "to": { "type": "string" }, "amount_in": { "type": "number" }, "quotes_checked": { "type": "number" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["best"],
  },
  outputExample: {
      "from": "Ether (WETH on Base)",
      "to": "USD Coin",
      "amount_in": 0.01,
      "best": {
        "fee_tier": 500,
        "amount_out_raw": "14494157",
        "gas_estimate": "73014",
        "amount_out": 14.494157,
        "price_per_in_unit": 1449.4157
      },
      "quotes_checked": 3,
      "quotes": [
        {
          "fee_tier": 500,
          "amount_out_raw": "14494157",
          "gas_estimate": "73014",
          "amount_out": 14.494157,
          "price_per_in_unit": 1449.4157
        },
        {
          "fee_tier": 3000,
          "amount_out_raw": "14468066",
          "gas_estimate": "72940",
          "amount_out": 14.468066,
          "price_per_in_unit": 1446.8066
        },
        {
          "fee_tier": 10000,
          "amount_out_raw": "14467087",
          "gas_estimate": "72955",
          "amount_out": 14.467087,
          "price_per_in_unit": 1446.7087
        }
      ],
      "source": "Uniswap V3 QuoterV2 on Base (on-chain read)",
      "note": "price_per_in_unit = amount_out / amount_in. Charged only when a pool quoted."
    },
  validate(q) {
    const from = resolveToken(q?.from);
    const to = resolveToken(q?.to);
    if (!from) return { ok: false, error: "invalid_from", hint: "eth, usdc or 0x token address" };
    if (!to) return { ok: false, error: "invalid_to", hint: "eth, usdc or 0x token address" };
    if (from.address === to.address) return { ok: false, error: "same_token", hint: "from and to must differ" };
    const amount = parseFloat(String(q?.amount ?? ""));
    if (!isFinite(amount) || amount <= 0 || amount > 1e15) return { ok: false, error: "invalid_amount", hint: "positive human amount like 0.01" };
    const fromDec = from.decimals ?? (isFinite(parseInt(q?.from_decimals)) ? parseInt(q?.from_decimals) : 18);
    const toDec = to.decimals ?? (isFinite(parseInt(q?.to_decimals)) ? parseInt(q?.to_decimals) : 18);
    if (fromDec < 0 || fromDec > 36 || toDec < 0 || toDec > 36) return { ok: false, error: "invalid_decimals" };
    const amountRaw = BigInt(Math.round(amount * 10 ** Math.min(fromDec, 9)) * 10 ** Math.max(fromDec - Math.min(fromDec, 9), 0));
    return { ok: true, value: { from, to, amount, fromDec, toDec, amountRaw } };
  },
  async run(v, _deps) {
    const { from, to, amount, fromDec, toDec, amountRaw } = v;
    const quotes = [];
    let lastErr = null;
    for (const fee of FEE_TIERS) {
      try {
        const data = encodeFunctionData_({ abi: QUOTER_ABI, functionName: "quoteExactInputSingle", args: [[from.address, to.address, amountRaw, fee, 0n]] });
        const hex = await client().request({ method: "eth_call", params: [{ to: QUOTER, data }, "latest"] });
        if (!hex || hex === "0x" || hex.length < 10) throw new Error("no_pool");
        const w = wordsFromHex(hex);
        quotes.push({ fee_tier: fee, amount_out_raw: w[0].toString(), gas_estimate: (w[3] ?? 0n).toString() });
      } catch (e) { lastErr = String(e?.message || e).slice(0, 60); if (process.env.X402_DEBUG) console.error("swap-quote fee", fee, "err:", e?.stack || e); }
    }
    if (quotes.length === 0) {
      return { ok: false, status: 404, error: "no_pool_found", note: "no payment was taken", detail: lastErr, hint: "check the pair and fee tiers 500/3000/10000" };
    }
    const denom = 10 ** toDec;
    const enriched = quotes.map((qz) => {
      const amountOut = Number(qz.amount_out_raw) / denom;
      return { ...qz, amount_out: Math.round(amountOut * 1e8) / 1e8, price_per_in_unit: amount > 0 ? Math.round((amountOut / amount) * 1e6) / 1e6 : null };
    });
    const best = enriched.reduce((a, b) => (b.amount_out > a.amount_out ? b : a));
    return {
      ok: true,
      result: {
        from: from.name || from.address, to: to.name || to.address, amount_in: amount,
        best,
        quotes_checked: FEE_TIERS.length,
        quotes: enriched,
        source: "Uniswap V3 QuoterV2 on Base (on-chain read)",
        note: "price_per_in_unit = amount_out / amount_in. Charged only when a pool quoted.",
      },
    };
  },
};

// local imports (kept at bottom so hoisting applies)
import { encodeFunctionData as encodeFunctionData_ } from "viem";
import { createPublicClient as _createPublicClient, http as _http } from "viem";
import { base as _base } from "viem/chains";

let _client = null;
function client() {
  if (!_client) _client = _createPublicClient({ chain: _base, transport: _http("https://mainnet.base.org") });
  return _client;
}
