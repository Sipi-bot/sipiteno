// x402-extract-angles: pull angle values out of text, offline.
// Engineering notes, game logs and geometry homework carry angles
// like 45 degrees, a 90 degree turn or 1.57 rad. Send text= to
// get each angle found, deduplicated, with first-seen position,
// the raw text, its unit, the value in degrees and in radians.
// Requires a degree or radian marker, so plain numbers stay out.
// No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-angles-preview.

export const extractAnglesTool = {
  slug: "x402-extract-angles",
  path: "/api/x402/x402-extract-angles",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Angles",
  tags: ["text", "data"],
  description:
    "Pull angle values out of text, offline. Engineering notes, game logs and geometry homework carry angles like 45 degrees, a 90 degree turn or 1.57 rad. text= returns each angle found, deduplicated, with first-seen position, its unit, the value in degrees and in radians. Requires a degree or radian marker, so plain numbers stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-angles-preview.",
  params: {
    text: { description: "Text to scan", example: "turn 45 degrees, then 1.57 rad, angle: 30 deg" },
  },
  required: [],
  exampleQuery: { text: "turn 45 degrees, then 1.57 rad" },
  outputSchema: { type: "object", properties: { angles: { type: "array" }, count: { type: "number" } }, required: ["angles", "count"] },
  outputExample: {
      "angles": [
        {
          "raw": "45 degrees",
          "unit": "deg",
          "degrees": 45,
          "radians": 0.7854,
          "first_at": 5
        },
        {
          "raw": "1.57 rad",
          "unit": "rad",
          "degrees": 89.95,
          "radians": 1.5699,
          "first_at": 22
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
    const push = (raw, deg, unit, at) => {
      const radians = Math.round((deg * Math.PI) / 180 * 10000) / 10000;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, unit, degrees: Math.round(deg * 100) / 100, radians, first_at: at });
    };
    for (const m of v.text.matchAll(/(\d+(?:\.\d+)?)\s?(?:°|º|degrees?|deg)(?![a-zA-Z])/gi)) {
      push(m[0].trim(), parseFloat(m[1]), "deg", m.index);
    }
    for (const m of v.text.matchAll(/(\d+(?:\.\d+)?)\s?(?:radians?|rad)\b/gi)) {
      const deg = (parseFloat(m[1]) * 180) / Math.PI;
      push(m[0].trim(), Math.round(deg * 100) / 100, "rad", m.index);
    }
    const angles = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { angles, count: angles.length } };
  },
};
