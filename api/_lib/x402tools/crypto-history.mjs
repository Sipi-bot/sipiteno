// Crypto History: per-call price trend for a token - current price plus change over 24h, 7d
// and 30d, from the DeFiLlama keyless chart endpoint. Agents use it to time entries and exits.
// Charged when the token resolves on DeFiLlama.

const PERIODS = ["24h", "7d", "30d"];
const SPAN_DAYS = { "24h": 2, "7d": 8, "30d": 32 };

async function llamaPrice(fetchImpl, coinId) {
  const r = await fetchImpl("https://coins.llama.fi/prices/current/" + coinId, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
  if (!r.ok) return null;
  const d = await r.json();
  return d.coins?.[coinId]?.price ?? null;
}

export const cryptoHistoryTool = {
  slug: "crypto-history",
  path: "/api/x402/crypto-history",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Crypto History",
  tags: ["crypto", "price", "history", "trend", "chart", "agents"],
  description:
    "Per-call price trend for any token DeFiLlama knows: current price plus change over 24h, 7d and 30d with daily data points. Use it before a trade or to report how a token moved. Charged when the token resolves. $0.005 USDC on Base. Free preview at /api/x402/crypto-history-preview.",
  params: {
    token: { description: "Token id: coingecko:ethereum, base:0x8335..., or a CoinGecko slug" },
    period: { description: "24h (default), 7d, or 30d" },
  },
  required: ["token"],
  exampleQuery: { token: "coingecko:ethereum", period: "7d" },
  outputSchema: {
    type: "object",
    properties: { price: { type: "number" }, "token": { "type": "string" }, "change_24h_pct": { "type": "number" }, "change_7d_pct": { "type": "number" }, "change_30d_pct": { "type": "number" }, "period": { "type": "string" }, "points": { "type": "array" }, "source": { "type": "string" }, "note": { "type": "string" } },
    required: ["price"],
  },
  outputExample: {
      "token": "coingecko:ethereum",
      "price": 1450.0416525,
      "change_24h_pct": -0.98,
      "change_7d_pct": 3.09,
      "change_30d_pct": 3.09,
      "period": "7d",
      "points": [
        {
          "t": "2026-12-06",
          "price": 1406.612048
        },
        {
          "t": "2026-12-07",
          "price": 1474.547478
        },
        {
          "t": "2026-12-08",
          "price": 1456.159254
        },
        {
          "t": "2026-12-09",
          "price": 1445.30847
        },
        {
          "t": "2026-12-10",
          "price": 1471.497109
        },
        {
          "t": "2026-12-11",
          "price": 1455.715127
        },
        {
          "t": "2026-12-12",
          "price": 1464.380796
        },
        {
          "t": "2026-12-13",
          "price": 1469.33
        }
      ],
      "source": "DeFiLlama keyless chart + current price",
      "note": "price is current from DeFiLlama; changes compare against the closest daily point before each cutoff. Charged when the token resolves."
    },
  validate(q) {
    const token = String(q?.token ?? "").trim();
    if (!token) return { ok: false, error: "missing_token", hint: "coingecko:ethereum, base:0x..., or a CoinGecko slug like bitcoin" };
    const coinId = token.includes(":") ? token : "coingecko:" + token;
    const period = String(q?.period ?? "24h").trim().toLowerCase();
    if (!PERIODS.includes(period)) return { ok: false, error: "invalid_period", hint: "24h, 7d or 30d" };
    return { ok: true, value: { coinId, token, period } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const start = now - SPAN_DAYS[v.period] * 86400;
    let chart, price;
    try {
      const r = await fetchImpl(`https://coins.llama.fi/chart/${encodeURIComponent(v.coinId)}?start=${start}&span=${SPAN_DAYS[v.period]}&period=1d`, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" } });
      if (!r.ok) return { ok: false, status: r.status === 400 ? 404 : 502, error: "token_not_found", note: "no payment was taken", hint: "use coingecko:ethereum or base:0x... ids" };
      chart = await r.json();
      price = await llamaPrice(fetchImpl, v.coinId);
    } catch (e) {
      return { ok: false, status: 502, error: "source_unreachable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    const pts = (chart.coins?.[v.coinId]?.prices || []).filter((p) => p.price > 0);
    if (!pts.length || price === null) {
      return { ok: false, status: 404, error: "no_price_data", note: "no payment was taken", hint: "check the token id spelling" };
    }
    const changes = {};
    for (const back of [["24h", 1], ["7d", 7], ["30d", 30]]) {
      const [label, days] = back;
      const cutoff = now - days * 86400;
      let base = null;
      for (const p of pts) if (p.timestamp <= cutoff) base = p.price;
      if (base === null && pts.length && pts[0].timestamp > cutoff - 86400) base = pts[0].price;
      changes[label] = base !== null ? Math.round((price / base - 1) * 10000) / 100 : null;
    }
    return {
      ok: true,
      result: {
        token: v.token,
        price,
        change_24h_pct: changes["24h"],
        change_7d_pct: changes["7d"],
        change_30d_pct: changes["30d"],
        period: v.period,
        points: pts.map((p) => ({ t: new Date(p.timestamp * 1000).toISOString().slice(0, 10), price: Math.round(p.price * 1e6) / 1e6 })),
        source: "DeFiLlama keyless chart + current price",
        note: "price is current from DeFiLlama; changes compare against the closest daily point before each cutoff. Charged when the token resolves.",
      },
    };
  },
};
