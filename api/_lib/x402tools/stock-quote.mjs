// Stock Quote: per-call US stock quote from Yahoo Finance chart API, keyless.
// Charged only when the symbol resolves to a live quote.

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36", Accept: "application/json" };

export const stockQuoteTool = {
  slug: "stock-quote",
  path: "/api/x402/stock-quote",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Stock Quote",
  tags: ["stocks", "stock-price", "finance", "equities", "market-data", "agents", "trading"],
  description:
    "Per-call US stock quote for one ticker: last price, previous close, change and percent change, day range and 52-week range, market state, straight from Yahoo Finance. No API key. Charged only when the ticker resolves to a live quote. $0.002 USDC on Base. Free preview at /api/x402/stock-quote-preview.",
  params: {
    symbol: { description: "US ticker, e.g. AAPL, TSLA, MSFT" },
  },
  required: ["symbol"],
  exampleQuery: { symbol: "AAPL" },
  outputSchema: {
    type: "object",
    properties: { symbol: { type: "string" }, price: { type: "number" }, previous_close: { type: "number" }, "name": { "type": "string" }, "change": { "type": "number" }, "change_pct": { "type": "number" }, "currency": { "type": "string" }, "market_state": { "type": ["string", "null"] }, "day_range": { "type": "array" }, "fifty_two_week_range": { "type": "array" }, "bars_5d": { "type": "number" }, "last_close_series": { "type": "array" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["price"],
  },
  outputExample: {
      "symbol": "AAPL",
      "name": "Apple Inc.",
      "price": 338.65,
      "previous_close": 345.87,
      "change": -7.22,
      "change_pct": -2.09,
      "currency": "USD",
      "market_state": null,
      "day_range": [
        338.17,
        342.353
      ],
      "fifty_two_week_range": [
        243.42,
        360.83
      ],
      "bars_5d": 5,
      "last_close_series": [
        349.46,
        354.05,
        352.27,
        341.43,
        338.65
      ],
      "source": "Yahoo Finance",
      "note": "Charged only when the ticker resolved to a live quote."
    },
  validate(q) {
    const symbol = String(q.symbol ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9.\-^]{1,12}$/.test(symbol)) return { ok: false, error: "invalid_symbol", hint: "US ticker like AAPL or TSLA" };
    return { ok: true, value: { symbol } };
  },
  async run({ symbol }, { fetch: fetchImpl }) {
    const res = await fetchImpl(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`, { signal: AbortSignal.timeout(15000), headers: UA });
    if (res.status === 404) return { ok: false, status: 404, error: "symbol_not_found", note: "no payment was taken", hint: "US ticker like AAPL" };
    if (!res.ok) throw new Error(`yahoo_${res.status}`);
    const d = await res.json();
    const r = d?.chart?.result?.[0];
    const meta = r?.meta;
    const price = typeof meta?.regularMarketPrice === "number" ? meta.regularMarketPrice : null;
    if (price === null || !isFinite(price)) {
      return { ok: false, status: 404, error: "symbol_not_found", note: "no payment was taken", hint: "US ticker like AAPL" };
    }
    // previous_close = the last completed session's close, NOT meta.chartPreviousClose
    // (that is the close before the 5-day window starts, which made change_pct wrong:
    // AAPL 16 Dec showed -7.7% instead of -0.7%).
    const ts = r?.timestamp || [];
    const rawCloses = r?.indicators?.quote?.[0]?.close || [];
    const bars = ts.map((t, i) => ({ t, c: rawCloses[i] })).filter((b) => typeof b.c === "number" && isFinite(b.c));
    const closes = bars.map((b) => b.c);
    const mkts = ts.length;
    const dayKey = (sec) => new Date(sec * 1000).toISOString().slice(0, 10);
    let prev = typeof meta?.previousClose === "number" ? meta.previousClose : null;
    if (prev === null && bars.length) {
      const last = bars[bars.length - 1];
      const lastIsToday = typeof meta?.regularMarketTime === "number" && dayKey(last.t) === dayKey(meta.regularMarketTime);
      const ref = lastIsToday ? bars[bars.length - 2] : last;
      prev = ref ? ref.c : null;
    }
    if (prev === null && typeof meta?.chartPreviousClose === "number" && bars.length <= 1) prev = meta.chartPreviousClose;
    const dayRange = [
      typeof meta?.regularMarketDayHigh === "number" ? meta.regularMarketDayHigh : null,
      typeof meta?.regularMarketDayLow === "number" ? meta.regularMarketDayLow : null,
    ].every((v) => v !== null) ? [meta.regularMarketDayLow, meta.regularMarketDayHigh] : null;
    const yr = [
      typeof meta?.fiftyTwoWeekLow === "number" ? meta.fiftyTwoWeekLow : null,
      typeof meta?.fiftyTwoWeekHigh === "number" ? meta.fiftyTwoWeekHigh : null,
    ].every((v) => v !== null) ? [meta.fiftyTwoWeekLow, meta.fiftyTwoWeekHigh] : null;
    return {
      ok: true,
      result: {
        symbol,
        name: meta?.longName || meta?.shortName || null,
        price,
        previous_close: prev !== null ? Math.round(prev * 100) / 100 : null,
        change: prev !== null ? Math.round((price - prev) * 100) / 100 : null,
        change_pct: prev ? Math.round(((price - prev) / prev) * 10000) / 100 : null,
        currency: meta?.currency || "USD",
        market_state: meta?.marketState || null,
        day_range: dayRange,
        fifty_two_week_range: yr,
        bars_5d: mkts,
        last_close_series: closes.slice(-5).map((c) => Math.round(c * 100) / 100),
        source: "Yahoo Finance",
        note: "Charged only when the ticker resolved to a live quote.",
      },
    };
  },
};
