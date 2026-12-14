// x402-extract-bloodtypes: pull blood type mentions out of text,
// offline. Medical forms, donor cards and game character sheets
// carry blood types like A+, O-, AB+ or B Rh negative. Send text=
// to get each blood type found, deduplicated, with first-seen
// position, the raw form, the normalized ABO group and the Rh
// sign. A blood context word (blood, type, donor, group) must sit
// nearby, so chemistry ions like O- stay out. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-bloodtypes-preview.

export const extractBloodtypesTool = {
  slug: "x402-extract-bloodtypes",
  path: "/api/x402/x402-extract-bloodtypes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Blood Types",
  tags: ["text", "data"],
  description:
    "Pull blood type mentions out of text, offline. Medical forms, donor cards and character sheets carry blood types like A+, O-, AB+ or B Rh negative. text= returns each blood type found, deduplicated, with first-seen position, the raw form, the normalized ABO group and the Rh sign. A blood context word must sit nearby, so chemistry ions stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-bloodtypes-preview.",
  params: {
    text: { description: "Text to scan", example: "blood type: A+, donor O-, patient AB Rh positive" },
  },
  required: [],
  exampleQuery: { text: "blood type A+" },
  outputSchema: { type: "object", properties: { bloodtypes: { type: "array" }, count: { type: "number" } }, required: ["bloodtypes", "count"] },
  outputExample: {
      "bloodtypes": [
        {
          "raw": "A+",
          "group": "A",
          "rh": "+",
          "first_at": 11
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
    const seen = new Set();
    const bloodtypes = [];
    const push = (raw, group, rh, at) => {
      const key = group + rh;
      if (seen.has(key)) return;
      seen.add(key);
      bloodtypes.push({ raw, group, rh, first_at: at });
    };
    for (const m of v.text.matchAll(/\b(AB|A|B|O)(?:\s?(?:Rh\s?)?(positive|negative|pos|neg)|\s?([+\u2212-]))(?![A-Za-z0-9])/g)) {
      // context anchor required
      const ctx = v.text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30);
      if (!/blood|donor|type|group|rh\b|patient/i.test(ctx)) continue;
      const raw = m[0].trim();
      const rhRaw = (m[2] || m[3] || "").toLowerCase();
      const rh = rhRaw.startsWith("pos") || rhRaw === "+" ? "+" : rhRaw.startsWith("neg") || rhRaw === "-" || rhRaw === "\u2212" ? "-" : null;
      if (!rh) continue;
      push(raw, m[1].toUpperCase(), rh, m.index);
    }
    bloodtypes.sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { bloodtypes, count: bloodtypes.length } };
  },
};
