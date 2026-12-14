// x402-extract-acronyms: pull acronym words out of text, offline.
// Docs, reports and tickets are full of acronyms like NASA, API,
// OKR, and sometimes spell them out: NASA (National Aeronautics
// and Space Administration). Send text= to get each acronym
// found, deduplicated case-insensitively, with first-seen
// position, letter count and the parenthesised expansion when one
// follows it. Two letters minimum, so stray capitals stay out.
// No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-acronyms-preview.

export const extractAcronymsTool = {
  slug: "x402-extract-acronyms",
  path: "/api/x402/x402-extract-acronyms",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Acronyms",
  tags: ["text", "data"],
  description:
    "Pull acronym words out of text, offline. Docs, reports and tickets are full of acronyms like NASA, API or OKR, sometimes spelled out in brackets. text= returns each acronym found, deduplicated case-insensitively, with first-seen position, letter count and the parenthesised expansion when one follows it. Two letters minimum, so stray capitals stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-acronyms-preview.",
  params: {
    text: { description: "Text to scan", example: "NASA and the API use OKR (objectives and key results)" },
  },
  required: [],
  exampleQuery: { text: "NASA and the API use OKR" },
  outputSchema: { type: "object", properties: { acronyms: { type: "array" }, count: { type: "number" } }, required: ["acronyms", "count"] },
  outputExample: {
      "acronyms": [
        {
          "acronym": "NASA",
          "letters": 4,
          "expansion": null,
          "first_at": 0
        },
        {
          "acronym": "API",
          "letters": 3,
          "expansion": null,
          "first_at": 13
        },
        {
          "acronym": "OKR",
          "letters": 3,
          "expansion": null,
          "first_at": 21
        }
      ],
      "count": 3
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    for (const m of v.text.matchAll(/\b([A-Z]{2,6}(?:[0-9])?)\b/g)) {
      const up = m[1];
      const after = v.text.slice(m.index + up.length, m.index + up.length + 2);
      // skip a "word" glued by a hyphen (e.g. NOT-scream) and stray caps mid-sentence
      if (after.startsWith("-") || after.startsWith("/")) continue;
      const low = up.toLowerCase();
      if (seen.has(low)) continue;
      // expansion only when the parenthesised phrase follows directly
      const em = v.text.slice(m.index + up.length, m.index + up.length + 82).match(/^\s*\(([^)]{3,80})\)/);
      seen.set(low, { acronym: up, letters: up.length, expansion: em ? em[1].trim() : null, first_at: m.index });
    }
    const acronyms = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { acronyms, count: acronyms.length } };
  },
};
