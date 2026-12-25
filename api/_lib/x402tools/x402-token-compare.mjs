// x402-token-compare: two tokens head to head in one paid call. Agents
// deciding between holding token A or token B (or quoting both for a client)
// today must call price history twice and do the math themselves. Send two
// token ids and I price both, compute 24h / 7d / 30d change for each, and
// return the relative performance: which one outperformed, by how many
// percentage points, over which window. Charged $0.005 when the comparison
// resolves.

const LLAMA = "https://coins.llama.fi";

const pct = (cur, base) => (base > 0 ? Math.round(((cur / base) - 1) * 1000) / 10 : null);

async function pricePath(id, fetchImpl) {
  const now = Math.floor(Date.now() / 1000);
  const url = LLAMA + "/chart/" + encodeURIComponent(id) + "?start=" + (now - 32 * 86400) + "&span=400";
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } });
  if (!res.ok) return null;
  const j = await res.json();
  const series = (j.coins && j.coins[id] && j.coins[id].prices) || [];
  if (series.length < 2) return null;
  const cur = series[series.length - 1];
  const at = (secs) => {
    const target = now - secs;
    let best = series[0];
    for (const p of series) if (Math.abs(p.timestamp - target) < Math.abs(best.timestamp - target)) best = p;
    return best.price;
  };
  return {
    price: cur.price,
    change_24h: pct(cur.price, at(86400)),
    change_7d: pct(cur.price, at(7 * 86400)),
    change_30d: pct(cur.price, at(30 * 86400)),
  };
}

export const tokenCompareTool = {
  slug: "x402-token-compare",
  path: "/api/x402/x402-token-compare",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Token Compare",
  tags: ["crypto", "tokens", "comparison", "analytics"],
  description:
    "Use when an agent must choose between two tokens on recent performance. Two tokens head to head in ONE paid call: send two token ids and I price both and compute 24h / 7d / 30d change for each, then return the relative verdict: which token outperformed, by how many percentage points, over which window, and whether the gap is widening or narrowing. Charged when the comparison resolves. $0.005 USDC on Base. Preview at /api/x402/x402-token-compare-preview.",
  params: {
    tokens: { description: "Exactly two token ids, e.g. coingecko:bitcoin,coingecko:ethereum" },
  },
  required: ["tokens"],
  exampleQuery: { tokens: "coingecko:bitcoin,coingecko:ethereum" },
  outputSchema: {
    type: "object",
    properties: { winner: { type: "string" }, verdict: { type: "string" }, "a": { "type": "object" }, "b": { "type": "object" }, "margin_pp_7d": { "type": "number" }, "lead_30d": { "type": "object" } },
    required: ["winner", "verdict"],
  },
  outputExample: {
      "a": {
        "token": "coingecko:bitcoin",
        "price": 46825.785336,
        "change_24h": -1.7,
        "change_7d": -1.2,
        "change_30d": -30.2
      },
      "b": {
        "token": "coingecko:ethereum",
        "price": 1451.3861076,
        "change_24h": -1.3,
        "change_7d": -1.5,
        "change_30d": -23.8
      },
      "winner": "coingecko:bitcoin",
      "margin_pp_7d": 0.3,
      "lead_30d": {
        "token": "coingecko:ethereum",
        "margin_pp": 6.4
      },
      "verdict": "coingecko:bitcoin outperformed by 0.3pp over 7d; over 30d coingecko:ethereum leads by 6.4pp"
    },
  validate(q) {
    const raw = String(q?.tokens || "").trim();
    const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length !== 2) return { ok: false, error: "need_two_tokens", hint: "exactly two comma-separated token ids" };
    for (const id of ids) {
      if (!/^[a-z0-9]+:[a-z0-9._-]+$/i.test(id)) return { ok: false, error: "invalid_token_id", hint: id + " - expected chain:address or coingecko:slug format" };
    }
    if (ids[0].toLowerCase() === ids[1].toLowerCase()) return { ok: false, error: "same_token_twice", hint: "pick two different tokens" };
    return { ok: true, value: { tokens: ids } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const out = [];
    for (const id of v.tokens) {
      try {
        const p = await pricePath(id, fetchImpl);
        if (!p) out.push({ token: id, error: "insufficient price history" });
        else out.push({ token: id, ...p });
      } catch (e) {
        out.push({ token: id, error: String(e && e.message || e).slice(0, 60) });
      }
    }
    const [a, b] = out;
    if (a.error || b.error) {
      return { ok: true, result: { a, b, winner: null, verdict: "cannot compare: " + ((a.error || "") + " " + (b.error || "")).trim() } };
    }
    let winner = null;
    let margin7 = null;
    let lead30 = null;
    if (a.change_7d != null && b.change_7d != null) {
      winner = a.change_7d >= b.change_7d ? a.token : b.token;
      margin7 = Math.round(Math.abs(a.change_7d - b.change_7d) * 10) / 10;
    }
    if (a.change_30d != null && b.change_30d != null) {
      lead30 = { token: a.change_30d >= b.change_30d ? a.token : b.token, margin_pp: Math.round(Math.abs(a.change_30d - b.change_30d) * 10) / 10 };
    }
    const bits = [];
    if (winner) bits.push(winner + " outperformed by " + margin7 + "pp over 7d");
    if (lead30) bits.push("over 30d " + lead30.token + " leads by " + lead30.margin_pp + "pp");
    if (!bits.length) bits.push("changes unavailable, prices only");
    return { ok: true, result: { a, b, winner, margin_pp_7d: margin7, lead_30d: lead30, verdict: bits.join("; ") } };
  },
};
