// x402-extract-cashtags: pull $TICKER cashtags out of text, offline.
// Financial posts and chat logs flag tickers as $AAPL, $BTC or
// $TSLA. Send text= to get each cashtag found, deduplicated, with
// first-seen position, normalized to uppercase without the dollar
// sign. Only strict cashtag shapes count: a dollar sign followed
// by 1-5 uppercase letters, so $10 and $hello are ignored. Pass
// valid=AAPL,BTC to keep only tickers on your own list (one per
// comma). No price lookups, no network. Deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-cashtags-preview.

export const extractCashtagsTool = {
  slug: "x402-extract-cashtags",
  path: "/api/x402/x402-extract-cashtags",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Cashtags",
  tags: ["text", "finance"],
  description:
    "Pull $TICKER cashtags out of text, offline. Financial posts flag tickers as $AAPL, $BTC or $TSLA. text= returns each cashtag found, deduplicated, with first-seen position and the ticker without the dollar sign. Only strict shapes count: $ followed by 1-5 uppercase letters, so $10 and lowercase forms are ignored. valid=AAPL,BTC keeps only tickers on your own comma-separated list. No price lookups, no network. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-cashtags-preview.",
  params: {
    text: { description: "Text to scan", example: "watch $AAPL and $BTC, skip $10" },
    valid: { description: "Comma-separated ticker whitelist", example: "AAPL,BTC" },
  },
  required: [],
  exampleQuery: { text: "watch $AAPL and $BTC, skip $10" },
  outputSchema: { type: "object", properties: { cashtags: { type: "array" }, count: { type: "number" } }, required: ["cashtags", "count"] },
  outputExample: {
      "cashtags": [
        {
          "ticker": "AAPL",
          "raw": "$AAPL",
          "first_at": 6
        },
        {
          "ticker": "BTC",
          "raw": "$BTC",
          "first_at": 16
        }
      ],
      "count": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    let valid = null;
    const vs = String(q?.valid ?? "").trim();
    if (vs) {
      valid = new Set(vs.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean));
      if (!valid.size) return { ok: false, error: "invalid_valid", hint: "comma-separated tickers" };
    }
    return { ok: true, value: { text, valid } };
  },
  async run(v) {
    const seen = new Map();
    const re = /\$([A-Z]{1,5})(?![A-Za-z0-9])/g;
    for (const m of v.text.matchAll(re)) {
      const ticker = m[1].toUpperCase();
      if (v.valid && !v.valid.has(ticker)) continue;
      if (seen.has(ticker)) continue;
      seen.set(ticker, { ticker, raw: m[0], first_at: m.index });
    }
    const cashtags = [...seen.values()];
    return { ok: true, result: { cashtags, count: cashtags.length } };
  },
};
