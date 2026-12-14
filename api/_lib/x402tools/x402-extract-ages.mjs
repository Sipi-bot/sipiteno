// x402-extract-ages: pull ages out of text, offline. Profiles,
// case notes and support tickets carry ages like 32 years old,
// aged 45 or age 18 plus. Send text= to get each age found,
// deduplicated, with first-seen position, the raw text and the
// age in years. Requires an age context word nearby, so plain
// numbers stay out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-ages-preview.

export const extractAgesTool = {
  slug: "x402-extract-ages",
  path: "/api/x402/x402-extract-ages",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Ages",
  tags: ["text", "data"],
  description:
    "Pull ages out of text, offline. Profiles, case notes and support tickets carry ages like 32 years old, aged 45 or age 18 plus. text= returns each age found, deduplicated, with first-seen position, the raw text and the age in years. Requires an age context word nearby, so plain numbers stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-ages-preview.",
  params: {
    text: { description: "Text to scan", example: "client is 32 years old, aged 45, minimum age 18+" },
  },
  required: [],
  exampleQuery: { text: "client is 32 years old" },
  outputSchema: { type: "object", properties: { ages: { type: "array" }, count: { type: "number" } }, required: ["ages", "count"] },
  outputExample: {
      "ages": [
        {
          "raw": "32 years old",
          "years": 32,
          "first_at": 10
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
    const seen = new Map();
    const push = (raw, years, at) => {
      if (years < 0 || years > 130) return;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, years, first_at: at });
    };
    for (const m of v.text.matchAll(/(\d{1,3})\s?years?\s?old/gi)) {
      push(m[0].trim(), parseInt(m[1], 10), m.index);
    }
    for (const m of v.text.matchAll(/\b(?:aged?|age)\s?:?\s?(\d{1,3})(?![\d.])\s?(?:years?|yo|\+)?/gi)) {
      push(m[0].trim(), parseInt(m[1], 10), m.index);
    }
    for (const m of v.text.matchAll(/(\d{1,3})\s?yo\b/gi)) {
      push(m[0].trim(), parseInt(m[1], 10), m.index);
    }
    const ages = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { ages, count: ages.length } };
  },
};
