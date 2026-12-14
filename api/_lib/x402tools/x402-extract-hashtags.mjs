// x402-extract-hashtags: pull hashtags out of text, offline.
// Social posts, campaign reports and support tickets carry tags
// like #launch, #BlackFriday or #devlife. Send text= to get each
// hashtag found, deduplicated case-insensitively, with first-seen
// position, the original casing and a total-occurrences count.
// Digits and underscores are allowed inside tags; a bare "#" with
// nothing after it stays out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-hashtags-preview.

export const extractHashtagsTool = {
  slug: "x402-extract-hashtags",
  path: "/api/x402/x402-extract-hashtags",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Hashtags",
  tags: ["text", "social"],
  description:
    "Pull hashtags out of text, offline. Social posts, campaign reports and support tickets carry tags like #launch, #BlackFriday or #devlife. text= returns each hashtag found, deduplicated case-insensitively, with first-seen position, the original casing and a total-occurrences count across the text. Digits and underscores are allowed inside tags, and a bare hash sign with nothing after it stays out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-hashtags-preview.",
  params: {
    text: { description: "Text to scan", example: "Shipping today #launch #DevLife #launch" },
  },
  required: [],
  exampleQuery: { text: "Shipping today #launch #DevLife" },
  outputSchema: { type: "object", properties: { hashtags: { type: "array" }, count: { type: "number" } }, required: ["hashtags", "count"] },
  outputExample: {
      "hashtags": [
        {
          "tag": "launch",
          "casing": "launch",
          "occurrences": 1,
          "first_at": 15
        },
        {
          "tag": "devlife",
          "casing": "DevLife",
          "occurrences": 1,
          "first_at": 23
        }
      ],
      "count": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    for (const m of v.text.matchAll(/#([A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_])/g)) {
      const low = m[1].toLowerCase();
      if (seen.has(low)) {
        seen.get(low).occurrences += 1;
        continue;
      }
      seen.set(low, { tag: low, casing: m[1], occurrences: 1, first_at: m.index });
    }
    const hashtags = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { hashtags, count: hashtags.length } };
  },
};
