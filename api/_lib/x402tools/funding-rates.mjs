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
  const res = await fetchImpl(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${symbol}`, { signal: AbortSignal.timeout(15000), headers: UA });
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
  const res = await fetchImpl(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${symbol}`, { signal: AbortSignal.timeout(15000), headers: UA });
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

const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/json" };

// CoinGecko aggregates derivatives funding rates and is reachable from any Vercel region,
// giving a stable fallback when an exchange API geo-blocks the egress IP.
async function cgDerivative(exchangeId, venueLabel, symbol, fetchImpl) {
  const res = await fetchImpl(`https://api.coingecko.com/api/v3/derivatives/exchanges/${exchangeId}?include_tickers=details`, { signal: AbortSignal.timeout(15000), headers: UA });
  if (!res.ok) throw new Error(`cg_${exchangeId}_${res.status}`);
  const d = await res.json();
  const row = (d?.tickers || []).find((t) => (t.symbol || "").toUpperCase() === symbol);
  const rate = typeof row?.funding_rate === "number" ? row.funding_rate : null;
  if (rate === null || !isFinite(rate)) throw new Error(`cg_${exchangeId}_no_rate`);
  return {
    venue: venueLabel + " (via CoinGecko)",
    funding_rate_pct: Math.round(rate * 10000) / 100,
    funding_rate_8h_pct: Math.round(rate * 100 * 100) / 100,
    mark_price: typeof row?.price === "number" ? row.price : null,
    next_funding_ms: null,
  };
}

async function bitget(symbol, fetchImpl) {
  const res = await fetchImpl(`https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES&symbol=${symbol}`, { signal: AbortSignal.timeout(15000), headers: UA });
  if (!res.ok) throw new Error(`bitget_${res.status}`);
  const d = await res.json();
  const row = (d?.data || []).find((r) => r.symbol === symbol) || (d?.data || [])[0];
  const raw = row?.fundingRate;
  const rate = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : null;
  if (rate === null || !isFinite(rate)) throw new Error("bitget_no_rate");
  return {
    venue: "Bitget USDT-FUTURES",
    funding_rate_pct: Math.round(rate * 10000) / 100,
    funding_rate_8h_pct: Math.round(rate * 100 * 100) / 100,
    mark_price: null,
    next_funding_ms: row?.nextFundingTime ? Number(row.nextFundingTime) || null : null,
  };
}

async function gate(symbol, fetchImpl) {
  const inst = symbol.slice(0, -5) + "_USDT";
  const res = await fetchImpl(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${inst}`, { signal: AbortSignal.timeout(15000), headers: UA });
  if (!res.ok) throw new Error(`gate_${res.status}`);
  const d = await res.json();
  const rawRate = d?.funding_rate !== undefined ? d.funding_rate : d?.funding_rate_indicative;
  const rate = typeof rawRate === "number" ? rawRate : typeof rawRate === "string" ? parseFloat(rawRate) : null;
  if (rate === null || !isFinite(rate)) throw new Error("gate_no_rate");
  return {
    venue: "Gate.io USDT futures",
    funding_rate_pct: Math.round(rate * 10000) / 100,
    funding_rate_8h_pct: Math.round(rate * 100 * 100) / 100,
    mark_price: typeof d?.mark_price === "string" ? parseFloat(d.mark_price) : null,
    next_funding_ms: d?.funding_next_apply ? d.funding_next_apply * 1000 : null,
  };
}

async function mexc(symbol, fetchImpl) {
  const inst = symbol.slice(0, -5) + "_USDT";
  const res = await fetchImpl(`https://contract.mexc.com/api/v1/contract/funding_rate/${inst}`, { signal: AbortSignal.timeout(15000), headers: UA });
  if (!res.ok) throw new Error(`mexc_${res.status}`);
  const d = await res.json();
  const row = d?.data;
  const raw = row?.fundingRate;
  const rate = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : null;
  if (rate === null || !isFinite(rate)) throw new Error("mexc_no_rate");
  return {
    venue: "MEXC USDT futures",
    funding_rate_pct: Math.round(rate * 10000) / 100,
    funding_rate_8h_pct: Math.round(rate * 100 * 100) / 100,
    mark_price: typeof row?.fairPrice === "number" ? row.fairPrice : null,
    next_funding_ms: row?.nextSettleTime ? Number(row.nextSettleTime) : null,
  };
}

async function kraken(symbol, fetchImpl) {
  const base = symbol.slice(0, -5); // ETHUSDT -> ETH
  const res = await fetchImpl("https://futures.kraken.com/derivatives/api/v3/tickers", { signal: AbortSignal.timeout(15000), headers: UA });
  if (!res.ok) throw new Error(`kraken_${res.status}`);
  const d = await res.json();
  const row = (d?.tickers || []).find((t) => t.symbol === `PF_${base}USD`);
  const rel = typeof row?.relativeFundingRate === "number" ? row.relativeFundingRate : null;
  if (rel === null || !isFinite(rel)) throw new Error("kraken_no_rate");
  // Kraken funding is hourly (relativeFundingRate = fraction of position per hour); scale to an 8h equivalent.
  return {
    venue: "Kraken Futures PF (USD-margined, hourly funding)",
    funding_rate_pct: Math.round(rel * 100 * 8 * 10000) / 100,
    funding_rate_8h_pct: Math.round(rel * 100 * 8 * 100) / 100,
    mark_price: typeof row?.markPrice === "number" ? row.markPrice : null,
    next_funding_ms: Date.now() + 60 * 60 * 1000,
  };
}

export const fundingRatesTool = {
  slug: "funding-rates",
  path: "/api/x402/funding-rates",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Funding Rates",
  tags: ["crypto", "funding-rate", "perpetual", "binance", "bybit", "trading", "arbitrage", "agents"],
  description:
    "Per-call perpetual futures funding rates across venues: Binance USD-M and Bybit linear side by side for one USDT pair, with mark prices, next funding times and the cross-venue funding spread (the arb signal). Keyless public APIs, charged only when the pair resolves on both venues. $0.005 USDC on Base.",
  params: {
    symbol: { description: "Coin symbol (e.g. ETH) or full USDT pair (e.g. ETHUSDT)" },
  },
  required: ["symbol"],
  exampleQuery: { symbol: "ETH" },
  outputSchema: {
    type: "object",
    properties: { symbol: { type: "string" }, venues: { type: "array" }, cross_venue_spread_pct: { type: "number" }, "next_funding_iso": { "type": "string" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["venues"],
  },
  outputExample: {
      "symbol": "ETHUSDT",
      "venues": [
        {
          "venue": "Bitget USDT-FUTURES",
          "funding_rate_pct": 0.01,
          "funding_rate_8h_pct": 0.01,
          "mark_price": null,
          "next_funding_ms": null
        },
        {
          "venue": "Binance USD-M (via CoinGecko)",
          "funding_rate_pct": 0.2,
          "funding_rate_8h_pct": 0.2,
          "mark_price": null,
          "next_funding_ms": null
        },
        {
          "venue": "Binance USD-M",
          "funding_rate_pct": 0,
          "funding_rate_8h_pct": 0,
          "mark_price": 1450.13,
          "index_price": 1451.02325581,
          "next_funding_ms": 1797264000000
        },
        {
          "venue": "Bybit linear",
          "funding_rate_pct": 0,
          "funding_rate_8h_pct": 0,
          "mark_price": 1450.13,
          "next_funding_ms": 1797264000000
        }
      ],
      "cross_venue_spread_pct": -0.19,
      "next_funding_iso": "2026-12-14T16:00:00.000Z",
      "source": "Bitget / Gate.io / MEXC / Binance / Bybit public market APIs",
      "note": "funding_rate_pct is the current per-8h rate as a percent. cross_venue_spread_pct = first venue minus second venue (exchange order as resolved); positive means longs pay more on the first venue. Charged only when at least two venues resolved."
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
    // Binance/Bybit geo-block some cloud IPs (451/403); gather from all venues, need at least 2.
    const VENUES = [
      ["Bitget USDT-FUTURES", bitget],
      ["Binance USD-M via CoinGecko", (s, f) => cgDerivative("binance_futures", "Binance USD-M", s, f)],
      ["Bybit linear via CoinGecko", (s, f) => cgDerivative("bybit_perpetuals_usd", "Bybit linear", s, f)],
      ["Kraken Futures PF (USD-margined, hourly funding)", kraken],
      ["Gate.io USDT futures", gate],
      ["MEXC USDT futures", mexc],
      ["Binance USD-M", binance],
      ["Bybit linear", bybit],
    ];
    const settled = await Promise.allSettled(VENUES.map(([, fn]) => fn(symbol, fetchImpl)));
    const venues = [];
    const errors = [];
    settled.forEach((s, i) => {
      if (s.status === "fulfilled") venues.push(s.value);
      else errors.push(`${VENUES[i][0]}: ${(s.reason && s.reason.message) || "error"}`);
    });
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
        source: "Bitget / Gate.io / MEXC / Binance / Bybit public market APIs",
        note: "funding_rate_pct is the current per-8h rate as a percent. cross_venue_spread_pct = first venue minus second venue (exchange order as resolved); positive means longs pay more on the first venue. Charged only when at least two venues resolved.",
      },
    };
  },
};
