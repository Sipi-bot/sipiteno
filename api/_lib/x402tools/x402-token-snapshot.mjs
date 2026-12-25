// x402-token-snapshot: one paid call, a whole watchlist checked. An agent
// tracking several tokens today pays for a separate history call per token.
// Send up to 10 token ids and I fetch each one's price path from DeFiLlama
// and return per token: current price, 24h / 7d / 30d change, trend verdict
// (up / down / flat), plus a batch summary. Charged $0.005 when the
// snapshot resolves.

const LLAMA = "https://coins.llama.fi";

export const tokenSnapshotTool = {
  slug: "x402-token-snapshot",
  path: "/api/x402/x402-token-snapshot",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Token Snapshot",
  tags: ["crypto", "tokens", "watchlist", "snapshot", "analytics"],
  description:
    "Check a whole watchlist in ONE paid call: send up to 10 token ids (coingecko:bitcoin, coingecko:ethereum...) and I fetch each token's price path and return per token: current price, 24h / 7d / 30d change percent, and a trend verdict up/down/flat, plus a batch summary of how many are up. The fastest read on a basket of tokens before an agent acts. Charged when the snapshot resolves. $0.005 USDC on Base. Preview at /api/x402/x402-token-snapshot-preview.",
  params: {
    tokens: { description: "Comma-separated token ids, max 10, e.g. coingecko:bitcoin,coingecko:ethereum" },
  },
  required: ["tokens"],
  exampleQuery: { tokens: "coingecko:bitcoin,coingecko:ethereum,coingecko:solana" },
  outputSchema: {
    type: "object",
    properties: { count: { type: "number" }, up: { type: "number" }, verdict: { type: "string" }, "down": { "type": "number" }, "flat": { "type": "number" }, "tokens": { "type": "array" } },
    required: ["count", "up", "verdict"],
  },
  outputExample: {
      "count": 3,
      "up": 0,
      "down": 1,
      "flat": 2,
      "tokens": [
        {
          "token": "coingecko:bitcoin",
          "price": 46825.785336,
          "price_at": 1797250805,
          "change_24h": -1.7,
          "change_7d": -1.2,
          "change_30d": -30.2,
          "trend": "flat"
        },
        {
          "token": "coingecko:ethereum",
          "price": 1451.3861076,
          "price_at": 1797250805,
          "change_24h": -1.3,
          "change_7d": -1.5,
          "change_30d": -23.8,
          "trend": "flat"
        },
        {
          "token": "coingecko:solana",
          "price": 57.17951052,
          "price_at": 1797250805,
          "change_24h": -0.3,
          "change_7d": -7.4,
          "change_30d": -24.4,
          "trend": "down"
        }
      ],
      "verdict": "3 of 3 tokens priced; 0 up, 1 down, 2 flat over the window"
    },
  validate(q) {
    const raw = String(q?.tokens || "").trim();
    if (!raw) return { ok: false, error: "missing_tokens", hint: "comma-separated token ids, max 10, e.g. coingecko:bitcoin" };
    const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (!ids.length) return { ok: false, error: "missing_tokens", hint: "comma-separated token ids, max 10" };
    if (ids.length > 10) return { ok: false, error: "too_many_tokens", hint: "max 10 tokens per call" };
    for (const id of ids) {
      if (!/^[a-z0-9]+:[a-z0-9._-]+$/i.test(id)) return { ok: false, error: "invalid_token_id", hint: id + " - expected chain:address or coingecko:slug format" };
    }
    return { ok: true, value: { tokens: ids } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = fetchImpl;
    const now = Math.floor(Date.now() / 1000);
    const span = 32 * 86400;
    const rows = [];
    for (const id of v.tokens) {
      const row = { token: id, price: null };
      try {
        const url = LLAMA + "/chart/" + encodeURIComponent(id) + "?start=" + (now - span) + "&span=400";
        const res = await _f(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
        if (res.ok) {
          const j = await res.json();
          const series = (j.coins && j.coins[id] && j.coins[id].prices) || [];
          if (series.length >= 2) {
            const cur = series[series.length - 1];
            row.price = cur.price;
            row.price_at = cur.timestamp;
            const at = (secs) => {
              const target = now - secs;
              let best = series[0];
              for (const p of series) if (Math.abs(p.timestamp - target) < Math.abs(best.timestamp - target)) best = p;
              return best.price;
            };
            const d24 = at(86400), d7 = at(7 * 86400), d30 = at(30 * 86400);
            const pct = (base) => (base > 0 ? Math.round(((row.price / base) - 1) * 1000) / 10 : null);
            row.change_24h = pct(d24);
            row.change_7d = pct(d7);
            row.change_30d = pct(d30);
            const c7 = row.change_7d;
            row.trend = c7 == null ? "unknown" : c7 > 2 ? "up" : c7 < -2 ? "down" : "flat";
          } else {
            row.reason = "insufficient price history";
          }
        } else {
          row.reason = "price source HTTP " + res.status;
        }
      } catch (e) {
        row.reason = String(e && e.message || e).slice(0, 60);
      }
      rows.push(row);
    }
    const okRows = rows.filter((r) => r.price != null);
    const up = okRows.filter((r) => r.trend === "up").length;
    const down = okRows.filter((r) => r.trend === "down").length;
    const flat = okRows.length - up - down;
    const bits = [okRows.length + " of " + rows.length + " tokens priced"];
    if (okRows.length) bits.push(up + " up, " + down + " down, " + flat + " flat over the window");
    const failed = rows.length - okRows.length;
    if (failed) bits.push(failed + " not found in the price source");
    return { ok: true, result: { count: rows.length, up, down, flat, tokens: rows, verdict: bits.join("; ") } };
  },
};
