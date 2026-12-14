// Trending Coins: per-call hottest crypto searches from CoinGecko trending endpoint, keyless.
// Charged only when trending data resolves.

const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/json" };

export const trendingCoinsTool = {
  slug: "trending-coins",
  path: "/api/x402/trending-coins",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Trending Coins",
  tags: ["crypto", "trending", "trending-coins", "hot-crypto", "market-data", "agents"],
  description:
    "Per-call hottest crypto coins trending right now on CoinGecko: ranked list of the most searched coins with their symbols, market cap rank and price change over the last 24 hours. Keyless. Charged only when trending data resolves. $0.002 USDC on Base. Free preview at /api/x402/trending-coins-preview.",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: {
    type: "object",
    properties: { coins: { type: "array" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["coins"],
  },
  outputExample: {
      "coins": [
        {
          "rank": 1,
          "symbol": "BTC",
          "name": "Bitcoin",
          "market_cap_rank": 1,
          "price_change_24h_pct": -1.59,
          "price_usd": 46787.045402363015
        },
        {
          "rank": 2,
          "symbol": "TAO",
          "name": "Bittensor",
          "market_cap_rank": 43,
          "price_change_24h_pct": 1.27,
          "price_usd": 150.67549418501687
        },
        {
          "rank": 3,
          "symbol": "PI",
          "name": "Pi Network",
          "market_cap_rank": 79,
          "price_change_24h_pct": 2.93,
          "price_usd": 0.05825694216457152
        },
        {
          "rank": 4,
          "symbol": "WLFI",
          "name": "World Liberty Financial",
          "market_cap_rank": 152,
          "price_change_24h_pct": 4.58,
          "price_usd": 0.00676960590790336
        },
        {
          "rank": 5,
          "symbol": "SOL",
          "name": "Solana",
          "market_cap_rank": 7,
          "price_change_24h_pct": -0.63,
          "price_usd": 56.997685588522565
        },
        {
          "rank": 6,
          "symbol": "PENGU",
          "name": "Pudgy Penguins",
          "market_cap_rank": 141,
          "price_change_24h_pct": -0.91,
          "price_usd": 0.0032007575069742684
        },
        {
          "rank": 7,
          "symbol": "PEPE",
          "name": "Pepe",
          "market_cap_rank": 49,
          "price_change_24h_pct": -0.28,
          "price_usd": 0.000003592647296481333
        },
        {
          "rank": 8,
          "symbol": "ZEC",
          "name": "Zcash",
          "market_cap_rank": 11,
          "price_change_24h_pct": -1.49,
          "price_usd": 707.9301025840449
        },
        {
          "rank": 9,
          "symbol": "SUI",
          "name": "Sui",
          "market_cap_rank": 34,
          "price_change_24h_pct": -1.27,
          "price_usd": 0.5737015555009545
        },
        {
          "rank": 10,
          "symbol": "VVV",
          "name": "Venice Token",
          "market_cap_rank": 60,
          "price_change_24h_pct": -0.14,
          "price_usd": 23.087061591050798
        }
      ],
      "source": "CoinGecko search/trending public API",
      "note": "rank is CoinGecko trending position (most searched first). Charged only when trending data resolved."
    },
  validate() {
    return { ok: true, value: {} };
  },
  async run(_q, { fetch: fetchImpl }) {
    const res = await fetchImpl("https://api.coingecko.com/api/v3/search/trending", { signal: AbortSignal.timeout(15000), headers: UA });
    if (!res.ok) throw new Error(`coingecko_${res.status}`);
    const d = await res.json();
    const items = (d?.coins || []).slice(0, 10);
    if (items.length === 0) {
      return { ok: false, status: 502, error: "trending_unavailable", note: "no payment was taken" };
    }
    const coins = items.map((c, i) => {
      const it = c.item || {};
      const data = it.data || {};
      return {
        rank: i + 1,
        symbol: it.symbol || null,
        name: it.name || null,
        market_cap_rank: it.market_cap_rank ?? null,
        price_change_24h_pct: typeof data.price_change_percentage_24h?.usd === "number" ? Math.round(data.price_change_percentage_24h.usd * 100) / 100 : null,
        price_usd: typeof data.price === "number" ? data.price : null,
      };
    });
    return {
      ok: true,
      result: {
        coins,
        source: "CoinGecko search/trending public API",
        note: "rank is CoinGecko trending position (most searched first). Charged only when trending data resolved.",
      },
    };
  },
};
