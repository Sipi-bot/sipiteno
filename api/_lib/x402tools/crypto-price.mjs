// Crypto Price: pay-per-call token price, no API key on the caller side.
// Backends (both keyless): CoinGecko simple price for major coins by symbol,
// GeckoTerminal for on-chain tokens by contract address (base network default).
// Charged only when a price was actually resolved.

const COIN_IDS = {
  btc: "bitcoin", eth: "ethereum", sol: "solana", xrp: "ripple", doge: "dogecoin",
  ada: "cardano", avax: "avalanche-2", link: "chainlink", dot: "polkadot", matic: "matic-network",
  pol: "polygon-ecosystem-token", uni: "uniswap", aave: "aave", ldo: "lido-dao", arb: "arbitrum",
  op: "optimism", base: "base", usdc: "usd-coin", usdt: "tether", dai: "dai", pepe: "pepe",
  shib: "shiba-inu", bnb: "binancecoin", trx: "tron", ltc: "litecoin", atom: "cosmos",
  near: "near", apt: "aptos", sui: "sui", ton: "the-open-network",
};
const EVM_RE = /^0x[a-fA-F0-9]{40}$/;
const VS = new Set(["usd", "eur", "gbp", "btc", "eth"]);

async function coingeckoPrice(symbol, vs, fetchImpl) {
  const id = COIN_IDS[symbol.toLowerCase()];
  if (!id) throw new Error("unknown_symbol");
  const u = `https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=${vs}&include_24hr_change=true&include_24hr_vol=true&include_last_updated_at=true`;
  const res = await fetchImpl(u, { signal: AbortSignal.timeout(15000), headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`coingecko_${res.status}`);
  const d = await res.json();
  const row = d[id];
  if (!row || typeof row[vs] !== "number") throw new Error("no_price");
  return {
    price: row[vs],
    currency: vs,
    change_24h_pct: typeof row[`${vs}_24h_change`] === "number" ? Math.round(row[`${vs}_24h_change`] * 100) / 100 : null,
    volume_24h: typeof row[`${vs}_24h_vol`] === "number" ? Math.round(row[`${vs}_24h_vol`]) : null,
    source: "CoinGecko",
    updated_at: row.last_updated_at ? new Date(row.last_updated_at * 1000).toISOString() : null,
  };
}

async function geckoTerminalPrice(address, vs, fetchImpl) {
  const u = `https://api.geckoterminal.com/api/v2/networks/base/tokens/${address}`;
  const res = await fetchImpl(u, { signal: AbortSignal.timeout(15000), headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`geckoterminal_${res.status}`);
  const d = await res.json();
  const a = d?.data?.attributes || {};
  const priceNum = typeof a.price_usd === "string" ? parseFloat(a.price_usd) : a.price_usd;
  if (typeof priceNum !== "number" || !isFinite(priceNum)) throw new Error("no_price");
  return {
    price: vs === "usd" ? priceNum : null,
    currency: vs === "usd" ? "usd" : "usd_only_for_contract_addresses",
    token_symbol: a.symbol || null,
    token_name: a.name || null,
    volume_24h: typeof a.volume_usd?.h24 === "number" ? Math.round(a.volume_usd.h24) : null,
    fdv: typeof a.fdv_usd === "string" ? parseFloat(a.fdv_usd) : null,
    source: "GeckoTerminal (base network)",
    updated_at: a.price_change_percentage_24h !== undefined ? null : null,
  };
}

export const cryptoPriceTool = {
  slug: "crypto-price",
  path: "/api/x402/crypto-price",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Crypto Price",
  tags: ["crypto", "price", "token", "base", "trading", "market-data", "agents"],
  description:
    "Pay-per-call crypto price with no API key and no signup on the caller side: any major coin by symbol (BTC, ETH, SOL, ...) or any Base-network token by contract address, with 24h change and volume. Keyless upstream, charged only when a price resolves. $0.002 USDC on Base.",
  params: {
    symbol: { description: "Coin symbol (e.g. BTC, ETH, SOL) or 0x contract address for a Base-network token" },
    vs: { description: "Quote currency: usd (default), eur, gbp, btc, eth" },
  },
  required: ["symbol"],
  exampleQuery: { symbol: "BTC" },
  outputSchema: {
    type: "object",
    properties: { price: { type: "number" }, currency: { type: "string" }, source: { type: "string" }, "symbol": { "type": "string" }, "change_24h_pct": { "type": "number" }, "volume_24h": { "type": "number" }, "updated_at": { "type": "string" }, "note": { "type": "string" } },
    required: ["price"],
  },
  outputExample: {
      "symbol": "BTC",
      "price": 46796,
      "currency": "usd",
      "change_24h_pct": -1.78,
      "volume_24h": 18797927739,
      "source": "CoinGecko",
      "updated_at": "2026-12-14T12:16:53.000Z",
      "note": "Aggregated spot price from CoinGecko. Charged on resolution."
    },
  validate(q) {
    const symbol = String(q.symbol ?? "").trim();
    const vs = String(q.vs ?? "usd").trim().toLowerCase() || "usd";
    if (!symbol || symbol.length > 200) return { ok: false, error: "invalid_symbol", hint: "coin symbol or 0x contract address" };
    if (!EVM_RE.test(symbol) && !/^[a-z0-9]{2,20}$/i.test(symbol)) return { ok: false, error: "invalid_symbol", hint: "coin symbol like BTC or 0x contract address" };
    if (!VS.has(vs)) return { ok: false, error: "invalid_vs", hint: "one of usd, eur, gbp, btc, eth" };
    return { ok: true, value: { symbol, vs } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    if (!v || typeof v !== "object" || typeof v.vs !== "string") {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const { symbol, vs } = v;
    if (EVM_RE.test(symbol)) {
      const p = await geckoTerminalPrice(symbol, vs, fetchImpl);
      return { ok: true, result: { symbol, ...p, note: "On-chain token price from GeckoTerminal, base network. Charged on resolution." } };
    }
    const p = await coingeckoPrice(symbol, vs, fetchImpl);
    return { ok: true, result: { symbol, ...p, note: "Aggregated spot price from CoinGecko. Charged on resolution." } };
  },
};
