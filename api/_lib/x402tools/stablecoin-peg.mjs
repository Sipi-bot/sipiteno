// Stablecoin Peg: per-call peg health check - market price vs $1, circulating supply, 24h flow,
// peg mechanism and top chains, from DeFiLlama's keyless stablecoins + prices APIs.
// Agents accepting stablecoin payments check depeg risk before pricing. Charged only when a price is found.

const STABLES_LIST = "https://stablecoins.llama.fi/stablecoins";
const PRICE_FMT = "https://coins.llama.fi/prices/current/coingecko:";

const KNOWN = {
  usdc: "usd-coin",
  usdt: "tether",
  dai: "dai",
  usds: "usds",
  pyusd: "paypal-usd",
};
const ALIASES = { "usd-coin": "usd-coin", tether: "tether", dai: "dai", usds: "usds", "paypal-usd": "paypal-usd" };

export const stablecoinPegTool = {
  slug: "stablecoin-peg",
  path: "/api/x402/stablecoin-peg",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Stablecoin Peg",
  tags: ["stablecoin", "peg", "depeg", "usdc", "usdt", "crypto", "agents"],
  description:
    "Per-call stablecoin peg health check: live market price vs $1 with the depeg percent, circulating supply with the 24h flow, peg mechanism (fiat/crypto-backed, algorithmic) and the top chains holding the supply. Keyless, from the DeFiLlama aggregator. Use it to check depeg risk before accepting a stablecoin payment. Charged only when a live price is found. $0.002 USDC on Base. Free preview at /api/x402/stablecoin-peg-preview.",
  params: {
    symbol: { description: "Stablecoin symbol: usdc (default), usdt, dai, usds, pyusd" },
  },
  required: [],
  exampleQuery: { symbol: "usdc" },
  outputSchema: {
    type: "object",
    properties: { peg_price: { type: "number" }, deviation_pct: { type: "number" }, "symbol": { "type": "string" }, "name": { "type": "string" }, "depeg_alert": { "type": "boolean" }, "circulating_usd": { "type": "number" }, "change_24h_usd": { "type": "number" }, "peg_mechanism": { "type": "string" }, "peg_type": { "type": "string" }, "chains_total": { "type": "number" }, "top_chains": { "type": "array" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["peg_price"],
  },
  outputExample: {
      "symbol": "USDC",
      "name": "USD Coin",
      "peg_price": 0.9998,
      "deviation_pct": -0.02,
      "depeg_alert": false,
      "circulating_usd": 69557596297,
      "change_24h_usd": -174236282,
      "peg_mechanism": "fiat-backed",
      "peg_type": "peggedUSD",
      "chains_total": 165,
      "top_chains": [
        {
          "chain": "Ethereum",
          "circulating_usd": 43718479297
        },
        {
          "chain": "Solana",
          "circulating_usd": 6389148244
        },
        {
          "chain": "Hyperliquid L1",
          "circulating_usd": 5595947716
        },
        {
          "chain": "Base",
          "circulating_usd": 4079393468
        },
        {
          "chain": "Arbitrum",
          "circulating_usd": 2070019751
        }
      ],
      "source": "DeFiLlama stablecoins + prices (keyless aggregator)",
      "note": "depeg_alert fires at +/-0.5% from $1. Charged only when a live price was found."
    },
  validate(q) {
    const s = String(q?.symbol ?? "usdc").trim().toLowerCase();
    const gecko = KNOWN[s] || ALIASES[s];
    if (!gecko) {
      return { ok: false, error: "unknown_symbol", hint: "supported: usdc, usdt, dai, usds, pyusd" };
    }
    return { ok: true, value: { symbol: s, gecko } };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    const headers = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" };
    let list, price;
    try {
      const r1 = await fetchImpl(STABLES_LIST, { signal: AbortSignal.timeout(5000), headers });
      if (!r1.ok) throw new Error("stables " + r1.status);
      list = (await r1.json())?.peggedAssets || [];
    } catch (e) {
      return { ok: false, status: 502, error: "upstream_unavailable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    let asset = list.find((a) => String(a.symbol || "").toLowerCase() === v.symbol && a.gecko_id === v.gecko)
      || list.find((a) => String(a.symbol || "").toLowerCase() === v.symbol && KNOWN[String(a.symbol || "").toLowerCase()] === v.gecko);
    if (!asset) {
      asset = list.find((a) => String(a.symbol || "").toLowerCase() === v.symbol);
    }
    if (!asset) {
      return { ok: false, status: 404, error: "symbol_not_found", note: "no payment was taken", hint: "supported: usdc, usdt, dai, usds, pyusd" };
    }
    try {
      const r2 = await fetchImpl(PRICE_FMT + v.gecko, { signal: AbortSignal.timeout(5000), headers });
      if (!r2.ok) throw new Error("prices " + r2.status);
      const j = await r2.json();
      const entry = (j.coins || {})["coingecko:" + v.gecko];
      if (!entry || entry.price == null) throw new Error("no_price");
      price = entry;
    } catch (e) {
      return { ok: false, status: 502, error: "price_unavailable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    const peg = price.price;
    const deviation = Math.round((peg - 1) * 10000) / 100;
    const circ = (asset.circulating || {}).peggedUSD || 0;
    const prev = (asset.circulatingPrevDay || {}).peggedUSD;
    const cc = asset.chainCirculating || {};
    const chains = Object.entries(cc)
      .map(([chain, data]) => ({ chain, circulating_usd: Math.round((data?.current || {}).peggedUSD || 0) }))
      .sort((a, b) => b.circulating_usd - a.circulating_usd)
      .slice(0, 5);
    const result = {
      symbol: String(asset.symbol || v.symbol).toUpperCase(), name: asset.name || null,
      peg_price: Math.round(peg * 10000) / 10000,
      deviation_pct: deviation,
      depeg_alert: Math.abs(deviation) >= 0.5,
      circulating_usd: Math.round(circ),
      change_24h_usd: prev != null ? Math.round(circ - prev) : null,
      peg_mechanism: asset.pegMechanism || null,
      peg_type: asset.pegType || null,
      chains_total: (asset.chains || []).length,
      top_chains: chains,
      source: "DeFiLlama stablecoins + prices (keyless aggregator)",
      note: "depeg_alert fires at +/-0.5% from $1. Charged only when a live price was found.",
    };
    return { ok: true, result };
  },
};
