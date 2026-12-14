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
    coins: [{ rank: 1, symbol: "BTC", name: "Bitcoin", market_cap_rank: 1, price_change_24h_pct: 2.1 }],
    source: "CoinGecko search/trending public API",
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
