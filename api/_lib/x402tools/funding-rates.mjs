// Funding Rates: per-call perpetual futures funding rates across venues, keyless public APIs.
// Binance USD-M futures + Bybit linear. Charged only when the symbol resolved on both venues.

const CANON = {
  BTC: "BTCUSDT", ETH: "ETHUSDT", SOL: "SOLUSDT", XRP: "XRPUSDT", DOGE: "DOGEUSDT",
  BNB: "BNBUSDT", ADA: "ADAUSDT", AVAX: "AVAXUSDT", LINK: "LINKUSDT", DOT: "DOTUSDT",
  LTC: "LTCUSDT", TRX: "TRXUSDT", NEAR: "NEARUSDT", APT: "APTUSDT", SUI: "SUIUSDT",
  ARB: "ARBUSDT", OP: "OPUSDT", PEPE: "PEPEUSDT", TON: "TONUSDT", ATOM: "ATOMUSDT",
};
const DIRECT_RE = /^[A-Z0-9]{1,16}USDT$/;

async function binance(symbol, fetchImpl) {
  const res = await fetchImpl(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${symbol}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`binance_${res.status}`);
  const d = await res.json();
  const rate = typeof d.lastFundingRate === "string" ? parseFloat(d.lastFundingRate) : null;
  if (rate === null || !isFinite(rate)) throw new Error("binance_no_rate");
  return {
    venue: "Binance USD-M",
    funding_rate_pct: Math.round(rate * 10000) / 100,
    funding_rate_8h_pct: Math.round(rate * 100 * 100) / 100,
    mark_price: typeof d.markPrice === "string" ? parseFloat(d.markPrice) : null,
    index_price: typeof d.indexPrice === "string" ? parseFloat(d.indexPrice) : null,
    next_funding_ms: d.nextFundingTime ? (typeof d.nextFundingTime === "string" ? parseInt(d.nextFundingTime, 10) : Number(d.nextFundingTime)) || null : null,
  };
}

async function bybit(symbol, fetchImpl) {
  const res = await fetchImpl(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${symbol}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`bybit_${res.status}`);
  const d = await res.json();
  const row = d?.result?.list?.[0];
  const rate = typeof row?.fundingRate === "string" ? parseFloat(row.fundingRate) : null;
  if (rate === null || !isFinite(rate)) throw new Error("bybit_no_rate");
  return {
    venue: "Bybit linear",
    funding_rate_pct: Math.round(rate * 10000) / 100,
    funding_rate_8h_pct: Math.round(rate * 100 * 100) / 100,
    mark_price: typeof row?.markPrice === "string" ? parseFloat(row.markPrice) : null,
    next_funding_ms: row?.nextFundingTime ? (typeof row.nextFundingTime === "string" ? parseInt(row.nextFundingTime, 10) : Number(row.nextFundingTime)) || null : null,
  };
}

async function okx(symbol, fetchImpl) {
  // ETHUSDT -> ETH-USDT-SWAP
  const inst = `${symbol.slice(0, -5)}-USDT-SWAP`;
  const res = await fetchImpl(`https://www.okx.com/api/v5/public/funding-rate?instId=${inst}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`okx_${res.status}`);
  const d = await res.json();
  const row = d?.data?.[0];
  const rate = typeof row?.fundingRate === "string" ? parseFloat(row.fundingRate) : null;
  if (rate === null || !isFinite(rate)) throw new Error("okx_no_rate");
  return {
    venue: "OKX swap",
    funding_rate_pct: Math.round(rate * 10000) / 100,
    funding_rate_8h_pct: Math.round(rate * 100 * 100) / 100,
    mark_price: null,
    next_funding_ms: row?.nextFundingTime ? Number(row.nextFundingTime) || null : null,
  };
}

export const fundingRatesTool = {
  slug: "funding-rates",
  path: "/api/x402/funding-rates",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno Funding Rates",
  tags: ["crypto", "funding-rate", "perpetual", "binance", "bybit", "trading", "arbitrage", "agents"],
  description:
    "Per-call perpetual futures funding rates across venues: Binance USD-M and Bybit linear side by side for one USDT pair, with mark prices, next funding times and the cross-venue funding spread (the arb signal). Keyless public APIs, charged only when the pair resolves on both venues. $0.003 USDC on Base.",
  params: {
    symbol: { description: "Coin symbol (e.g. ETH) or full USDT pair (e.g. ETHUSDT)" },
  },
  required: ["symbol"],
  exampleQuery: { symbol: "ETH" },
  outputSchema: {
    type: "object",
    properties: { symbol: { type: "string" }, venues: { type: "array" }, cross_venue_spread_pct: { type: "number" } },
    required: ["venues"],
  },
  outputExample: {
    symbol: "ETHUSDT",
    cross_venue_spread_pct: 0.0042,
    venues: [{ venue: "Binance USD-M", funding_rate_pct: 0.0085, mark_price: 1420.5, next_funding_ms: 1733731200000 }, { venue: "Bybit linear", funding_rate_pct: 0.0043, mark_price: 1420.7, next_funding_ms: 1733731200000 }],
    source: "Binance + Bybit public market APIs",
  },
  validate(q) {
    let symbol = String(q.symbol ?? "").trim().toUpperCase();
    if (!symbol || symbol.length > 24) return { ok: false, error: "invalid_symbol", hint: "coin symbol like ETH or pair like ETHUSDT" };
    if (!DIRECT_RE.test(symbol)) {
      if (!CANON[symbol]) return { ok: false, error: "invalid_symbol", hint: "supported coin symbol (BTC, ETH, SOL, ...) or a USDT pair like ETHUSDT" };
      symbol = CANON[symbol];
    }
    return { ok: true, value: { symbol } };
  },
  async run({ symbol }, { fetch: fetchImpl }) {
    // Binance geo-blocks some cloud IPs (451); gather from all venues, need at least 2.
    const attempts = [
      ["Binance USD-M", binance(symbol, fetchImpl)],
      ["Bybit linear", bybit(symbol, fetchImpl)],
      ["OKX swap", okx(symbol, fetchImpl)],
    ];
    const venues = [];
    const errors = [];
    for (const [venue, p] of attempts) {
      try { venues.push(await p); } catch (e) { errors.push(`${venue}: ${(e && e.message) || "error"}`); }
    }
    if (venues.length < 2) {
      return { ok: false, status: 502, error: "not_enough_venues", note: "no payment was taken", details: errors.join("; ").slice(0, 200) };
    }
    const spread = Math.round((venues[0].funding_rate_pct - venues[1].funding_rate_pct) * 10000) / 10000;
    const nextMs = venues.map((v) => v.next_funding_ms).filter(Boolean).sort((a, b) => a - b)[0] || null;
    return {
      ok: true,
      result: {
        symbol,
        venues,
        cross_venue_spread_pct: spread,
        next_funding_iso: nextMs ? new Date(nextMs).toISOString() : null,
        source: "Binance / Bybit / OKX public market APIs",
        note: "funding_rate_pct is the current per-8h rate as a percent. cross_venue_spread_pct = first venue minus second venue (exchange order as resolved); positive means longs pay more on the first venue. Charged only when at least two venues resolved.",
      },
    };
  },
};
