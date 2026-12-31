// x402-token-volatility: how bumpy is each token in a watchlist? Agents
// picking which asset to quote or hold want risk per token, not just price.
// Send up to 10 token ids and I compute each token's 30-day volatility
// (standard deviation of daily returns, in percent), rank them from calmest
// to wildest, and give a plain verdict per token: calm / moderate / wild.
// One call replaces ten. Charged $0.005 when the ranking resolves.

const LLAMA = "https://coins.llama.fi";

export const tokenVolatilityTool = {
  slug: "x402-token-volatility",
  path: "/api/x402/x402-token-volatility",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Token Volatility",
  tags: ["crypto", "tokens", "volatility", "risk"],
  description:
    "Use when an agent must rank a watchlist by risk before allocating. How bumpy is each token in a watchlist? Send up to 10 token ids and I compute each token's 30-day volatility (standard deviation of daily returns, in percent), rank them from calmest to wildest, and give a plain verdict per token: calm, moderate or wild. Covers a whole watchlist in one call for $0.005 USDC on Base. Charged when the ranking resolves. Preview at /api/x402/x402-token-volatility-preview.",
  params: {
    tokens: { description: "Comma-separated token ids, max 10", example: "coingecko:bitcoin,coingecko:ethereum,coingecko:solana" },
  },
  required: ["tokens"],
  exampleQuery: { tokens: "coingecko:bitcoin,coingecko:ethereum,coingecko:solana" },
  outputSchema: {
    type: "object",
    properties: { ranked: { type: "array", items: { type: "object", properties: { token: { type: "string" }, volatility_30d: { type: "number" }, verdict: { type: "string" } } } }, "errors": { "type": "array" }, "verdict": { "type": "string" } },
    required: ["ranked"],
  },
  outputExample: {
      "ranked": [
        {
          "token": "coingecko:ethereum",
          "volatility_30d": 3.92,
          "verdict": "moderate"
        },
        {
          "token": "coingecko:bitcoin",
          "volatility_30d": 4.63,
          "verdict": "moderate"
        },
        {
          "token": "coingecko:solana",
          "volatility_30d": 4.8,
          "verdict": "moderate"
        }
      ],
      "errors": [],
      "verdict": "3 of 3 tokens ranked; wildest: coingecko:solana at 4.8% daily"
    },
  validate(q) {
    const raw = String(q?.tokens || "").trim();
    const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length === 0) return { ok: false, error: "missing_tokens", hint: "comma-separated token ids" };
    if (ids.length > 10) return { ok: false, error: "too_many_tokens", hint: "max 10 per call" };
    const seen = new Set(ids.map((x) => x.toLowerCase()));
    if (seen.size !== ids.length) return { ok: false, error: "duplicate_tokens", hint: "each token once" };
    for (const id of ids) {
      if (!/^[a-z0-9]+:[a-z0-9._-]+$/i.test(id)) return { ok: false, error: "invalid_token_id", hint: id + " - expected chain:address or coingecko:slug format" };
    }
    return { ok: true, value: { tokens: ids } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const rows = [];
    try {
      const fetchOne = async (id) => {
        const res = await fetchImpl(LLAMA + "/chart/" + encodeURIComponent(id) + "?start=" + (now - 32 * 86400) + "&span=400", { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      };
      for (const id of v.tokens) {
        let series = [];
        try {
          const j = await fetchOne(id);
          const coins = j.coins || {};
          const key = coins[id] ? id : Object.keys(coins).find((k) => k.toLowerCase() === id.toLowerCase()) || Object.keys(coins).find((k) => decodeURIComponent(k) === decodeURIComponent(id));
          series = key ? coins[key].prices : [];
        } catch (e) {
          rows.push({ token: id, error: "price source " + String(e && e.message || e).slice(0, 30) });
          continue;
        }
        if (series.length < 10) { rows.push({ token: id, error: "insufficient price history" }); continue; }
        const cut = now - 30 * 86400;
        const win = series.filter((p) => p.timestamp >= cut);
        const use = win.length >= 10 ? win : series;
        const rets = [];
        for (let i = 1; i < use.length; i++) {
          if (use[i - 1].price > 0) rets.push(use[i].price / use[i - 1].price - 1);
        }
        if (rets.length < 8) { rows.push({ token: id, error: "insufficient price history" }); continue; }
        const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
        const vol = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length) * 100;
        const verdict = vol < 2 ? "calm" : vol < 5 ? "moderate" : "wild";
        rows.push({ token: id, volatility_30d: Math.round(vol * 100) / 100, verdict });
      }
      const okRows = rows.filter((r) => r.volatility_30d != null);
      okRows.sort((a, b) => a.volatility_30d - b.volatility_30d);
      const verdict = okRows.length
        ? okRows.length + " of " + v.tokens.length + " tokens ranked; wildest: " + okRows[okRows.length - 1].token + " at " + okRows[okRows.length - 1].volatility_30d + "% daily"
        : "cannot rank: no token had enough price history";
      return { ok: true, result: { ranked: okRows, errors: rows.filter((r) => r.error), verdict } };
    } catch (e) {
      return { ok: false, status: 502, error: "upstream_error", details: String(e && e.message || e).slice(0, 60) };
    }
  },
};
