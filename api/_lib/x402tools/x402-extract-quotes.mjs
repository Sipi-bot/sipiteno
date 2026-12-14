// x402-extract-quotes: pull quoted strings out of text, offline.
// Reviews, dialogs, chat logs and prompts carry quoted phrases:
// "fast delivery" or 'will buy again'. Send text= to get each
// quoted span found, deduplicated, with first-seen position, the
// inner text and which quote kind wrapped it (double, single,
// curly double, curly single). Unmatched openers stay out, so a
// lone quotation mark yields nothing. Smart-quote curly forms
// count too. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-quotes-preview.

export const extractQuotesTool = {
  slug: "x402-extract-quotes",
  path: "/api/x402/x402-extract-quotes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Quotes",
  tags: ["text", "social"],
  description:
    "Pull quoted strings out of text, offline. Reviews, dialogs, chat logs and prompts carry quoted phrases like fast delivery inside quotes. text= returns each quoted span found, deduplicated, with first-seen position, the inner text and which kind wrapped it: double, single, curly double or curly single. Unmatched openers stay out, so a lone quotation mark yields nothing, and smart curly forms count. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-quotes-preview.",
  params: {
    text: { description: "Text to scan", example: 'she said "fast delivery" and wrote \'will buy again\'' },
  },
  required: [],
  exampleQuery: { text: 'she said "fast delivery" ok' },
  outputSchema: { type: "object", properties: { quotes: { type: "array" }, count: { type: "number" } }, required: ["quotes", "count"] },
  outputExample: {
      "quotes": [
        {
          "text": "fast delivery",
          "kind": "double",
          "first_at": 9
        }
      ],
      "count": 1
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const PAIRS = [
      { open: '"', close: '"', kind: "double" },
      { open: "'", close: "'", kind: "single" },
      { open: "\u201c", close: "\u201d", kind: "curly-double" },
      { open: "\u2018", close: "\u2019", kind: "curly-single" },
    ];
    const seen = new Map();
    const chars = [...v.text];
    for (let i = 0; i < chars.length; i++) {
      const pair = PAIRS.find((p) => p.open === chars[i]);
      if (!pair) continue;
      const end = chars.indexOf(pair.close, i + 1);
      if (end === -1) continue;
      const inner = chars.slice(i + 1, end).join("");
      if (!inner.trim()) continue;
      const key = pair.kind + ":" + inner;
      if (seen.has(key)) continue;
      seen.set(key, { text: inner, kind: pair.kind, first_at: i });
      i = end;
    }
    const quotes = [...seen.values()];
    return { ok: true, result: { quotes, count: quotes.length } };
  },
};
