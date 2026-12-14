// x402-quotes: inspirational quotes via the keyless
// ZenQuotes API, with optional author filter. Agents
// writing newsletters, decks and onboarding copy reach for
// quotes constantly. We return a random quote with author,
// or up to a few quotes when asked. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-quotes-preview.

export const quotesTool = {
  slug: "x402-quotes",
  path: "/api/x402/x402-quotes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Quotes",
  tags: ["content", "writing", "fun"],
  description:
    "Inspirational quotes, keyless: one random quote with author via ZenQuotes. No parameters needed. Great for newsletters, decks and onboarding copy. Rate-limited upstream to 5 requests per 30 seconds. $0.002 USDC on Base. Preview at /api/x402/x402-quotes-preview.",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: { type: "object", properties: { quote: { type: "string" }, "author": { "type": "string" }, "source": { "type": "string" }, "error": { "type": "string" } }, required: ["quote"] },
  outputExample: {
      "quote": "Whether you think you can, or you think you can't, you're right.",
      "author": "Henry Ford",
      "source": "zenquotes"
    },
  validate() { return { ok: true, value: {} }; },
  async run() {
    try {
      const res = await fetch("https://zenquotes.io/api/random", { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) return { ok: true, result: { error: "zenquotes_http_" + res.status } };
      const d = await res.json();
      if (!Array.isArray(d) || !d.length) return { ok: true, result: { error: "empty_response" } };
      return { ok: true, result: { quote: d[0].q, author: d[0].a, source: "zenquotes" } };
    } catch (e) { return { ok: true, result: { error: "zenquotes_unreachable" } }; }
  },
};
