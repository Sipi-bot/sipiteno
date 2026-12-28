// Wallet Multicall: per-call snapshot of a Base wallet - ETH plus token balances in ONE round
// trip via the Multicall3 contract (keyless), with USD value per token from DeFiLlama.
// Charged only when the address resolves (empty wallet still counts as a valid answer).

import { encodeFunctionData, decodeFunctionResult } from "viem";

const RPC = "https://mainnet.base.org";
const M3 = "0xcA11bde05977b3631167028862bE2A173976CA11";
const AGG3 = [{ type: "function", name: "aggregate3", stateMutability: "payable", inputs: [{ name: "calls", type: "tuple[]", components: [{ name: "target", type: "address" }, { name: "allowFailure", type: "bool" }, { name: "callData", type: "bytes" }] }], outputs: [{ name: "returnData", type: "tuple[]", components: [{ name: "success", type: "bool" }, { name: "returnData", type: "bytes" }] }] }];
const ERC20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }];
const DEFAULT_TOKENS = [
  { symbol: "USDC", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 },
  { symbol: "USDT", address: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2", decimals: 6 },
  { symbol: "WETH", address: "0x4200000000000000000000000000000000000006", decimals: 18 },
  { symbol: "DAI", address: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", decimals: 18 },
];
async function rpc(method, params, tries = 2) {
  let lastErr;
  for (let t = 0; t < tries; t++) {
    try {
      const r = await fetch(RPC, { signal: AbortSignal.timeout(5000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const d = await r.json();
      if (d.error) throw new Error(d.error.message || "rpc_error");
      if (d.result === undefined || d.result === null) throw new Error("rpc_bad_response");
      return d.result;
    } catch (e) {
      lastErr = e;
      if (t + 1 < tries) await new Promise((rr) => setTimeout(rr, 300 * (t + 1)));
    }
  }
  throw lastErr;
}

export const walletMulticallTool = {
  slug: "wallet-multicall",
  path: "/api/x402/wallet-multicall",
  priceAtomic: 4000,
  priceLabel: "0.004",
  serviceName: "Sipiteno Wallet Multicall",
  tags: ["wallet", "balance", "multicall", "portfolio", "usd", "base", "agents"],
  description:
    "Per-call Base wallet snapshot in ONE call: ETH balance plus token balances (USDC, USDT, WETH, DAI by default, or your own token list) via Multicall3, each with USD value from DeFiLlama. Use it to check if an agent or user can afford something. Charged when the address resolves. $0.004 USDC on Base. Free preview at /api/x402/wallet-multicall-preview.",
  params: {
    address: { description: "0x wallet address on Base" },
    tokens: { description: "Optional comma-separated 0x token contract list (max 20); when omitted uses USDC, USDT, WETH, DAI", example: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  },
  required: ["address"],
  exampleQuery: { address: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" },
  outputSchema: {
    type: "object",
    properties: { eth_balance: { type: "number" }, tokens: { type: "array" }, "address": { "type": "string" }, "eth_price_usd": { "type": "number" }, "eth_usd": { "type": "number" }, "total_usd": { "type": "number" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["eth_balance", "tokens"],
  },
  outputExample: {
      "address": "0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85",
      "eth_balance": 0,
      "eth_price_usd": 1450.0416525,
      "eth_usd": 0,
      "tokens": [
        {
          "symbol": "USDC",
          "address": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          "balance": 7.852541,
          "price_usd": 0.999829565,
          "usd": 7.851203
        },
        {
          "symbol": "USDT",
          "address": "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
          "balance": 0,
          "price_usd": null,
          "usd": null
        },
        {
          "symbol": "WETH",
          "address": "0x4200000000000000000000000000000000000006",
          "balance": 0,
          "price_usd": null,
          "usd": null
        },
        {
          "symbol": "DAI",
          "address": "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
          "balance": 0,
          "price_usd": null,
          "usd": null
        }
      ],
      "total_usd": 7.851203,
      "source": "Multicall3 contract read on Base + DeFiLlama prices (keyless)",
      "note": "One wallet, one call: ETH plus every token balance at once. total_usd sums all tokens and ETH when prices are available. Charged when the address resolves, even if balances are zero."
    },
  validate(q) {
    const a = String(q?.address ?? "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return { ok: false, error: "invalid_address", hint: "0x wallet address" };
    let tokens = DEFAULT_TOKENS;
    if (q?.tokens && String(q.tokens).trim()) {
      const list = String(q.tokens).split(",").map((s) => s.trim()).filter(Boolean);
      if (list.length > 20) return { ok: false, error: "too_many_tokens", hint: "max 20 token contracts" };
      if (list.some((t) => !/^0x[0-9a-fA-F]{40}$/.test(t))) return { ok: false, error: "invalid_token_address", hint: "comma-separated 0x contract addresses" };
      tokens = list.map((address, i) => ({ symbol: `token_${i + 1}`, address, decimals: 18 }));
    }
    return { ok: true, value: { address: a.toLowerCase(), tokens } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    let ethWei, m3res, decoded;
    try {
      const calldata = encodeFunctionData({ abi: AGG3, functionName: "aggregate3", args: [v.tokens.map((t) => ({ target: t.address, allowFailure: true, callData: encodeFunctionData({ abi: ERC20, functionName: "balanceOf", args: [v.address] }) }))] });
      [ethWei, m3res] = await Promise.all([
        rpc("eth_getBalance", [v.address, "latest"]),
        rpc("eth_call", [{ to: M3, data: calldata }, "latest"]),
      ]);
      decoded = decodeFunctionResult({ abi: AGG3, functionName: "aggregate3", data: m3res });
    } catch (e) {
      return { ok: false, status: 502, error: "rpc_unreachable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    // decodeFunctionResult unwraps a single tuple[] output: decoded IS the results array
    // (if viem ever wraps it, decoded[0] would itself be an array)
    const ret = Array.isArray(decoded[0]) ? decoded[0] : decoded;
    const nonZeroIds = [];
    const tokens = v.tokens.map((t, i) => {
      const okRes = ret[i]?.success === true;
      const raw = okRes ? BigInt(ret[i].returnData) : 0n;
      const bal = okRes ? Number(raw) / 10 ** t.decimals : null;
      if (okRes && raw > 0n) nonZeroIds.push(`base:${t.address.toLowerCase()}`);
      return { symbol: t.symbol, address: t.address, balance: bal, price_usd: null, usd: null };
    });
    // USD values via DeFiLlama keyless prices, only for non-zero balances
    const ethUsd = await _f("https://coins.llama.fi/prices/current/coingecko:ethereum", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => d.coins?.["coingecko:ethereum"]?.price ?? null)
      .catch(() => null);
    if (nonZeroIds.length) {
      const prices = await _f("https://coins.llama.fi/prices/current/" + nonZeroIds.join(","), { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } })
        .then((r) => (r.ok ? r.json() : {}))
        .then((d) => d.coins || {})
        .catch(() => ({}));
      for (const t of tokens) {
        const p = prices[`base:${t.address.toLowerCase()}`]?.price;
        if (p != null && t.balance !== null) { t.price_usd = p; t.usd = Math.round(t.balance * p * 1e6) / 1e6; }
      }
    }
    const ethBal = Number(ethWei) / 1e18;
    const total = tokens.reduce((s, t) => s + (t.usd ?? 0), 0) + (ethUsd !== null ? ethBal * ethUsd : 0);
    return {
      ok: true,
      result: {
        address: v.address,
        eth_balance: ethBal,
        eth_price_usd: ethUsd,
        eth_usd: ethUsd !== null ? Math.round(ethBal * ethUsd * 1e6) / 1e6 : null,
        tokens,
        total_usd: Math.round(total * 1e6) / 1e6,
        source: "Multicall3 contract read on Base + DeFiLlama prices (keyless)",
        note: "One wallet, one call: ETH plus every token balance at once. total_usd sums all tokens and ETH when prices are available. Charged when the address resolves, even if balances are zero.",
      },
    };
  },
};
