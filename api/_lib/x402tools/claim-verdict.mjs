// Claim Verdict: check a market claim against live data before an agent
// repeats it. Answers supported / contradicted / unknown, shows the figure
// behind the answer, and states when the answer expires. Inspired by the
// "Right Call" pattern (Blockchain IQ build contest, Dec 2026); implemented on
// our own free public source (CoinGecko top-100 markets, keyless). v1 verifies
// price-level claims (above/below $X), rank claims (top N) and 24h change
// claims (up/down X%) for coins in the top 100 by market cap.
// Charged only when a verdict could be produced against live data.

const MARKETS = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1";

const SYMBOLS = {
  btc: "bitcoin", eth: "ethereum", sol: "solana", xrp: "ripple", doge: "dogecoin",
  ada: "cardano", bnb: "binancecoin", trx: "tron", ton: "the-open-network",
  avax: "avalanche-2", link: "chainlink", dot: "polkadot", matic: "matic-network", pol: "polygon-ecosystem-token",
  ltc: "litecoin", bch: "bitcoin-cash", near: "near", apt: "aptos", arb: "arbitrum", op: "optimism",
  atom: "cosmos", uniswap: "uniswap", uni: "uniswap", fil: "filecoin", etc: "ethereum-classic",
};

const NUM_RE = /(\$|usd\s?|usdc\s?)?([0-9][0-9,]*(?:\.[0-9]+)?)(billion|million|b\b|m\b|k\b)?/i;

function parseNum(word) {
  const m = NUM_RE.exec(word);
  if (!m) return null;
  let n = Number(m[2].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const unit = (m[3] || "").toLowerCase();
  if (unit.startsWith("b")) n *= 1e9;
  else if (unit.startsWith("m") && unit !== "m" || unit === "m") n *= 1e6;
  else if (unit === "k") n *= 1e3;
  return n;
}

function parseClaim(claim) {
  const text = String(claim || "");
  const lower = text.toLowerCase();
  // coin symbol: stand-alone word
  const symMatch = lower.match(new RegExp("\\b(" + Object.keys(SYMBOLS).join("|") + ")\\b"));
  const symbol = symMatch ? symMatch[1] : null;
  if (!symbol) return { symbol: null };
  // price-level claim
  const above = /\b(above|over|more than|higher than|at least|exceeds?)\b/.test(lower);
  const below = /\b(below|under|less than|lower than|at most|falls? under)\b/.test(lower);
  const priceM = lower.match(/\$([0-9][0-9,]*(?:\.[0-9]+)?)(k|\s?thousand|\s?million)?/);
  let price = null;
  if (priceM) {
    price = Number(priceM[1].replace(/,/g, ""));
    const u = (priceM[2] || "").trim();
    if (u === "k" || u === "thousand") price *= 1e3;
    if (u === "million") price *= 1e6;
  }
  // rank claim
  const topM = lower.match(/\btop\s*([0-9]{1,3})\b/) || lower.match(/\branked?\s*(?:#|number\s*)?([0-9]{1,3})\b/);
  // 24h change claim
  let chg = null;
  const chgM = lower.match(/\b(?:up|down)\s*([0-9]+(?:\.[0-9]+)?)\s*%/);
  if (chgM) chg = { dir: lower.includes("down") && !lower.slice(0, chgM.index).includes("not") ? "down" : "up", pct: Number(chgM[1]) };
  return { symbol, above, below, price, top_n: topM ? Number(topM[1]) : null, change: chg };
}

export const claimVerdictTool = {
  slug: "claim-verdict",
  path: "/api/x402/claim-verdict",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Claim Verdict",
  tags: ["claims", "verification", "market-data", "crypto", "agents", "research"],
  description:
    "Before an AI agent repeats a market claim, check it against live data. Answers supported, contradicted or unknown, shows the figure behind the answer, and says when the answer expires. v1 verifies price-level claims (BTC above $100k), rank claims (SOL in the top 3) and 24h change claims (ETH up 5%) for the top 100 coins by market cap, from the keyless CoinGecko markets endpoint. $0.01 USDC on Base. Free preview at /api/x402/claim-verdict-preview.",
  params: {
    claim: { description: "The market claim to verify, e.g. 'BTC is above $100k' or 'SOL is a top 3 coin' or 'ETH is up 5% today'" },
  },
  required: ["claim"],
  exampleQuery: { claim: "BTC is above $100k" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["supported", "contradicted", "unknown"] },
      claim: { type: "string" },
      coin: { type: ["string", "null"] },
      figure: { type: ["string", "null"] },
      live_values: { type: ["object", "null"] },
      source: { type: "string" },
      expires_at: { type: "string" },
      note: { type: "string" },
    },
    required: ["verdict"],
  },
  outputExample: {
    verdict: "supported",
    claim: "BTC is above $100k",
    coin: "bitcoin",
    figure: "bitcoin price $101234.56 is above $100000",
    live_values: { price_usd: 101234.56, rank: 1, change_24h_pct: 1.2 },
    source: "CoinGecko markets (top 100, keyless)",
    expires_at: "2027-01-02T12:15:00.000Z",
    note: "Verdict reflects the market at check time and expires in 15 minutes. Re-check before repeating the claim.",
  },
  validate(q) {
    const c = String(q?.claim ?? "").trim();
    if (c.length < 3 || c.length > 500) return { ok: false, error: "invalid_claim", hint: "claim text, 3-500 chars" };
    return { ok: true, value: { claim: c } };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    const parsed = parseClaim(v.claim);
    if (!parsed.symbol) {
      return { ok: true, result: { verdict: "unknown", claim: v.claim, coin: null, figure: null, source: "CoinGecko markets (top 100, keyless)", expires_at: null, note: "No recognized coin symbol (top-100 coins, symbol or name) or no verifiable price/rank/change claim was found in the text. Nothing was charged beyond the check." } };
    }
    let rows;
    try {
      const r = await fetchImpl(MARKETS, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" }, signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error("markets " + r.status);
      rows = await r.json();
    } catch (e) {
      return { ok: false, status: 502, error: "upstream_unavailable", note: "no payment was taken", detail: String(e).slice(0, 60) };
    }
    const id = SYMBOLS[parsed.symbol];
    const row = (rows || []).find((x) => x.id === id);
    if (!row) {
      return { ok: true, result: { verdict: "unknown", claim: v.claim, coin: id, figure: null, source: "CoinGecko markets (top 100, keyless)", expires_at: null, note: "Coin is outside the top 100 by market cap; v1 cannot verify it. Nothing charged beyond the check." } };
    }
    const checks = [];
    if (parsed.price != null && (parsed.above || parsed.below)) {
      const cmp = parsed.above ? row.current_price >= parsed.price : row.current_price <= parsed.price;
      checks.push({ ok: cmp, figure: `${id} price $${row.current_price} is ${parsed.above ? "above" : "below"} $${parsed.price}` });
    }
    if (parsed.top_n != null) {
      checks.push({ ok: row.market_cap_rank <= parsed.top_n, figure: `${id} market cap rank ${row.market_cap_rank}, claim was top ${parsed.top_n}` });
    }
    if (parsed.change) {
      const pct = row.price_change_percentage_24h;
      const ok = parsed.change.dir === "up" ? pct >= parsed.change.pct : pct <= -parsed.change.pct;
      checks.push({ ok, figure: `${id} 24h change ${pct == null ? "n/a" : pct.toFixed(2) + "%"}, claim was ${parsed.change.dir} ${parsed.change.pct}%` });
    }
    if (!checks.length) {
      return { ok: true, result: { verdict: "unknown", claim: v.claim, coin: id, figure: null, live_values: { price_usd: row.current_price, rank: row.market_cap_rank, change_24h_pct: row.price_change_percentage_24h }, source: "CoinGecko markets (top 100, keyless)", expires_at: null, note: "Recognized the coin but no verifiable price-level, rank or 24h-change claim. Nothing charged beyond the check." } };
    }
    const allOk = checks.every((c) => c.ok);
    const result = {
      verdict: allOk ? "supported" : "contradicted",
      claim: v.claim,
      coin: id,
      figure: checks.map((c) => c.figure).join("; "),
      checks,
      live_values: { price_usd: row.current_price, rank: row.market_cap_rank, change_24h_pct: row.price_change_percentage_24h, market_cap_usd: row.market_cap },
      source: "CoinGecko markets (top 100, keyless)",
      expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      note: "Verdict reflects the market at check time and expires in 15 minutes. Re-check before repeating the claim.",
      checked_at: new Date().toISOString(),
    };
    return { ok: true, result };
  },
};
