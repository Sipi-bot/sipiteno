// x402-token-range: where is a token inside its own recent price range?
// Agents quoting "is this a good entry or a local top?" need high, low and
// the current position in that range. Send a token id and I compute the
// 30-day high and low from the price path, where the current price sits as
// a percentile of that range (0 = at the low, 100 = at the high), and a
// plain verdict (near the top / mid-range / near the bottom). Also returns
// distance from the high and the low in percent. Charged $0.005 when the
// range resolves.

const LLAMA = "https://coins.llama.fi";

export const tokenRangeTool = {
  slug: "x402-token-range",
  path: "/api/x402/x402-token-range",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Token Range",
  tags: ["crypto", "tokens", "range", "analytics"],
  description:
    "Use when you need to know whether a token trades near its 30-day high or low. Where is a token inside its own recent price range? Send a token id and I compute the 30-day high and low, where the current price sits as a percentile of that range (0 = at the low, 100 = at the high), and a plain verdict: near the top, mid-range or near the bottom. Plus distance from the high and low in percent. Charged when the range resolves. $0.005 USDC on Base. Preview at /api/x402/x402-token-range-preview.",
  params: {
    token: { description: "Token id, e.g. coingecko:ethereum", example: "coingecko:ethereum" },
    days: { description: "Range window: 7, 30 or 90 days (default 30)", example: "30" },
  },
  required: ["token"],
  exampleQuery: { token: "coingecko:ethereum", days: "30" },
  outputSchema: {
    type: "object",
    properties: { percentile: { type: "number" }, verdict: { type: "string" }, "token": { "type": "string" }, "days": { "type": "number" }, "price": { "type": "number" }, "high": { "type": "number" }, "low": { "type": "number" }, "from_high_pct": { "type": "number" }, "from_low_pct": { "type": "number" } },
    required: ["percentile", "verdict"],
  },
  outputExample: {
      "token": "coingecko:ethereum",
      "days": 30,
      "price": 1451.3861076,
      "high": 1905.2601300304364,
      "low": 1355.2274367659666,
      "percentile": 17,
      "from_high_pct": -23.82,
      "from_low_pct": 7.1,
      "verdict": "near the bottom of its 30d range: 17% of its 30d range, 23.82% below the high"
    },
  validate(q) {
    const token = String(q?.token || "").trim();
    if (!token) return { ok: false, error: "missing_token", hint: "token id like coingecko:ethereum" };
    if (!/^[a-z0-9]+:[a-z0-9._-]+$/i.test(token)) return { ok: false, error: "invalid_token_id", hint: token + " - expected chain:address or coingecko:slug format" };
    let days = 30;
    if (q?.days != null && String(q.days).trim() !== "") {
      days = parseInt(String(q.days), 10);
      if (![7, 30, 90].includes(days)) return { ok: false, error: "invalid_days", hint: "days must be 7, 30 or 90" };
    }
    return { ok: true, value: { token, days } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const start = now - (v.days + 2) * 86400;
    const url = LLAMA + "/chart/" + encodeURIComponent(v.token) + "?start=" + start + "&span=400";
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
      if (!res.ok) return { ok: false, status: 502, error: "price_source_unavailable", hint: "upstream price source HTTP " + res.status + "; not charged" };
      const j = await res.json();
      const series = (j.coins && (j.coins[v.token] || j.coins[decodeURIComponent(v.token)]) && (j.coins[v.token] || j.coins[decodeURIComponent(v.token)]).prices) || [];
      if (series.length < 3) return { ok: false, status: 404, error: "insufficient_price_history", hint: "fewer than 3 price points for " + v.token + "; not charged" };
      const cut = now - v.days * 86400;
      const win = series.filter((p) => p.timestamp >= cut);
      const use = win.length >= 3 ? win : series;
      const prices = use.map((p) => p.price);
      const cur = series[series.length - 1];
      const high = Math.max(...prices);
      const low = Math.min(...prices);
      let pct = 50;
      if (high > low) pct = Math.round(((cur.price - low) / (high - low)) * 100);
      const r1 = (x) => Math.round(x * 100) / 100;
      const fromHigh = r1(((cur.price / high) - 1) * 100);
      const fromLow = r1(((cur.price / low) - 1) * 100);
      const verdict = pct >= 80 ? "near the top of its " + v.days + "d range" : pct <= 20 ? "near the bottom of its " + v.days + "d range" : "mid-range";
      return {
        ok: true,
        result: {
          token: v.token,
          days: v.days,
          price: cur.price,
          high: high,
          low: low,
          percentile: pct,
          from_high_pct: fromHigh,
          from_low_pct: fromLow,
          verdict: verdict + ": " + pct + "% of its " + v.days + "d range, " + Math.abs(fromHigh) + "% below the high",
        },
      };
    } catch (e) {
      return { ok: false, status: 502, error: "price_source_unavailable", hint: String(e && e.message || e).slice(0, 60) };
    }
  },
};
