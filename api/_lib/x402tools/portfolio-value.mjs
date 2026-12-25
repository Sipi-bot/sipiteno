// Portfolio Value: per-call cross-chain balance sheet for a wallet - native + stablecoin
// balances across Ethereum, Base, Arbitrum, Optimism and Polygon in ONE call, each valued
// in USD via DeFiLlama keyless prices, with a grand total. The agent's balance sheet.
// Charged when the address resolves on at least one chain.

const CHAINS = {
  ethereum: { rpc: "https://ethereum-rpc.publicnode.com", rpcs: ["https://ethereum-rpc.publicnode.com", "https://ethereum.drpc.org", "https://eth.llamarpc.com", "https://rpc.ankr.com/eth"], native: "ETH", nativePriceId: "coingecko:ethereum" },
  base: { rpc: "https://base-rpc.publicnode.com", rpcs: ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org", "https://base-mainnet.public.blastapi.io"], native: "ETH", nativePriceId: "coingecko:ethereum" },
  arbitrum: { rpc: "https://arbitrum-one-rpc.publicnode.com", rpcs: ["https://arbitrum-one-rpc.publicnode.com", "https://arbitrum.drpc.org", "https://arb1.arbitrum.io/rpc"], native: "ETH", nativePriceId: "coingecko:ethereum" },
  optimism: { rpc: "https://optimism-rpc.publicnode.com", rpcs: ["https://optimism-rpc.publicnode.com", "https://optimism.drpc.org", "https://mainnet.optimism.io"], native: "ETH", nativePriceId: "coingecko:ethereum" },
  polygon: { rpc: "https://polygon-bor-rpc.publicnode.com", rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org", "https://polygon-rpc.com"], native: "POL", nativePriceId: "coingecko:matic-network" },
};
const TOKENS = {
  ethereum: [{ symbol: "USDC", address: "0xA0b86991c6218b36C1d19D4a2e9Eb0cE3606eB48" }, { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7" }],
  base: [{ symbol: "USDC", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }, { symbol: "USDT", address: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2" }],
  arbitrum: [{ symbol: "USDC", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" }, { symbol: "USDT", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C3822BB389" }],
  optimism: [{ symbol: "USDC", address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85" }, { symbol: "USDT", address: "0x94b008aA00379f2daCc0C83aa3dFE50A20eCCC5B" }],
  polygon: [{ symbol: "USDC", address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359" }, { symbol: "USDT", address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F" }],
};
async function rpc(urlOrUrls, method, params) {
  const urls = Array.isArray(urlOrUrls) ? urlOrUrls : [urlOrUrls];
  let last = null;
  for (const url of urls) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const d = await r.json();
      if (d.error) throw new Error(d.error.message || "rpc_error");
      return d.result;
    } catch (e) { last = e; }
  }
  throw last || new Error("all_rpcs_failed");
}

export const portfolioValueTool = {
  slug: "portfolio-value",
  path: "/api/x402/portfolio-value",
  priceAtomic: 6000,
  priceLabel: "0.006",
  serviceName: "Sipiteno Portfolio Value",
  tags: ["portfolio", "net-worth", "balance", "multichain", "stablecoins", "agents"],
  description:
    "Per-call cross-chain balance sheet for any wallet: native token plus USDC and USDT balances on Ethereum, Base, Arbitrum, Optimism and Polygon in ONE call, every line valued in USD via DeFiLlama, with one grand total. Use it as the agent's net worth check before spending or reporting. Charged when the address resolves on at least one chain. $0.006 USDC on Base. Free preview at /api/x402/portfolio-value-preview.",
  params: {
    address: { description: "0x wallet address (same address is checked on all five chains)" },
  },
  required: ["address"],
  exampleQuery: { address: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85" },
  outputSchema: {
    type: "object",
    properties: { chains: { type: "array" }, total_usd: { type: "number" }, "address": { "type": "string" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["chains", "total_usd"],
  },
  outputExample: {
      "address": "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85",
      "chains": [
        {
          "chain": "ethereum",
          "native": "ETH",
          "native_balance": 0,
          "native_usd": 0,
          "tokens": [
            {
              "symbol": "USDC",
              "balance": 0,
              "usd": null
            },
            {
              "symbol": "USDT",
              "balance": 0,
              "usd": null
            }
          ],
          "total_usd": 0
        },
        {
          "chain": "base",
          "native": "ETH",
          "native_balance": 0,
          "native_usd": 0,
          "tokens": [
            {
              "symbol": "USDC",
              "balance": 7.852541,
              "usd": 7.851203
            },
            {
              "symbol": "USDT",
              "balance": 0,
              "usd": null
            }
          ],
          "total_usd": 7.851203
        },
        {
          "chain": "arbitrum",
          "native": "ETH",
          "native_balance": 0,
          "native_usd": 0,
          "tokens": [
            {
              "symbol": "USDC",
              "balance": 0,
              "usd": null
            },
            {
              "symbol": "USDT",
              "balance": 0,
              "usd": null
            }
          ],
          "total_usd": 0
        },
        {
          "chain": "optimism",
          "native": "ETH",
          "native_balance": 0,
          "native_usd": 0,
          "tokens": [
            {
              "symbol": "USDC",
              "balance": 0,
              "usd": null
            },
            {
              "symbol": "USDT",
              "balance": 0,
              "usd": null
            }
          ],
          "total_usd": 0
        },
        {
          "chain": "polygon",
          "native": "POL",
          "native_balance": 0,
          "native_usd": null,
          "tokens": [
            {
              "symbol": "USDC",
              "balance": 0,
              "usd": null
            },
            {
              "symbol": "USDT",
              "balance": 0,
              "usd": null
            }
          ],
          "total_usd": 0
        }
      ],
      "total_usd": 7.851203,
      "source": "PublicNode RPCs on 5 chains + DeFiLlama prices (keyless)",
      "note": "One wallet, one call, five chains: native plus USDC/USDT on Ethereum, Base, Arbitrum, Optimism, Polygon, each line priced in USD and summed into total_usd. A zero balance is still a valid answer on chains that resolved."
    },
  validate(q) {
    const a = String(q?.address ?? "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return { ok: false, error: "invalid_address", hint: "0x wallet address" };
    return { ok: true, value: { address: a } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const hex = "0x" + v.address.slice(2).toLowerCase().padStart(64, "0");
    const BAL = "0x70a08231" + hex.slice(2).padStart(64, "0");
    const calls = [];
    for (const [chain, cfg] of Object.entries(CHAINS)) {
      calls.push(rpc(cfg.rpcs, "eth_getBalance", [v.address.toLowerCase(), "latest"]).then((r) => ({ chain, kind: "native", r })).catch(() => ({ chain, kind: "native", r: null })));
      for (const t of TOKENS[chain]) {
        calls.push(rpc(cfg.rpcs, "eth_call", [{ to: t.address, data: BAL }, "latest"]).then((r) => ({ chain, kind: t.symbol, r })).catch(() => ({ chain, kind: t.symbol, r: null })));
      }
    }
    const results = await Promise.all(calls);
    // any successful native balance means the address was checked on at least one chain
    const resolved = results.some((x) => x.kind === "native" && x.r !== null);
    if (!resolved) return { ok: false, status: 502, error: "rpcs_unreachable", note: "no payment was taken" };
    const byChain = {};
    for (const x of results) (byChain[x.chain] ||= {})[x.kind] = x.r;
    // USD prices: natives + all stablecoin contracts with nonzero balances
    const priceIds = new Set(Object.values(CHAINS).map((c) => c.nativePriceId));
    for (const [chain, b] of Object.entries(byChain)) {
      for (const t of TOKENS[chain]) {
        if (b[t.symbol] && b[t.symbol] !== "0x" && BigInt(b[t.symbol]) > 0n) priceIds.add(`${chain}:${t.address.toLowerCase()}`);
      }
    }
    let prices = {};
    try {
      const r = await _f("https://coins.llama.fi/prices/current/" + [...priceIds].join(","), { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
      if (r.ok) prices = (await r.json()).coins || {};
    } catch { /* USD values stay null */ }
    const chainsOut = [];
    let total = 0;
    for (const [chain, b] of Object.entries(byChain)) {
      const cfg = CHAINS[chain];
      const natPrice = prices[cfg.nativePriceId]?.price ?? null;
      const nativeBal = b.native !== null && b.native !== undefined ? Number(BigInt(b.native)) / 1e18 : null;
      const natUsd = natPrice !== null && nativeBal !== null ? Math.round(nativeBal * natPrice * 1e6) / 1e6 : null;
      const tokens = TOKENS[chain].map((t) => {
        const raw = b[t.symbol];
        const bal = raw && raw !== "0x" ? Number(BigInt(raw)) / 1e6 : raw === undefined ? null : 0;
        const p = prices[`${chain}:${t.address.toLowerCase()}`]?.price ?? null;
        const usd = p !== null && bal !== null ? Math.round(bal * p * 1e6) / 1e6 : null;
        return { symbol: t.symbol, balance: bal, usd };
      });
      const chainTotal = (natUsd ?? 0) + tokens.reduce((s, t) => s + (t.usd ?? 0), 0);
      total += chainTotal;
      chainsOut.push({ chain, native: cfg.native, native_balance: nativeBal, native_usd: natUsd, tokens, total_usd: Math.round(chainTotal * 1e6) / 1e6 });
    }
    return {
      ok: true,
      result: {
        address: v.address,
        chains: chainsOut,
        total_usd: Math.round(total * 1e6) / 1e6,
        source: "PublicNode RPCs on 5 chains + DeFiLlama prices (keyless)",
        note: "One wallet, one call, five chains: native plus USDC/USDT on Ethereum, Base, Arbitrum, Optimism, Polygon, each line priced in USD and summed into total_usd. A zero balance is still a valid answer on chains that resolved.",
      },
    };
  },
};
