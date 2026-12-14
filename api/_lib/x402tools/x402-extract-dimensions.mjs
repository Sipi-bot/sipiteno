// x402-extract-dimensions: pull width x height dimensions out of
// text, offline. Product listings, design specs and shipping
// labels carry sizes like 1920x1080, 2m x 3m or 10 by 15 cm. Send
// text= to get each dimension pair found, deduplicated, with
// first-seen position, the raw text, width, height, a shared unit
// when both sides carry one and the aspect ratio. A unit applies
// to both sides, so "2m x 3" reads as 2m x 3m. Numbers without an
// x, a multiplication sign or "by" between them stay out. No
// network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-dimensions-preview.

export const extractDimensionsTool = {
  slug: "x402-extract-dimensions",
  path: "/api/x402/x402-extract-dimensions",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Dimensions",
  tags: ["text", "data"],
  description:
    "Pull width x height dimensions out of text, offline. Product listings, design specs and shipping labels carry sizes like 1920x1080, 2m x 3m or 10 by 15 cm. text= returns each pair found, deduplicated, with first-seen position, width, height, a shared unit and the aspect ratio. A unit on one side applies to both, so 2m x 3 reads as 2m x 3m. Numbers without an x or by between them stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-dimensions-preview.",
  params: {
    text: { description: "Text to scan", example: "screen 1920x1080, canvas 2m x 3m, photo 10 by 15 cm" },
  },
  required: [],
  exampleQuery: { text: "screen 1920x1080, canvas 2m x 3m" },
  outputSchema: { type: "object", properties: { dimensions: { type: "array" }, count: { type: "number" } }, required: ["dimensions", "count"] },
  outputExample: {
      "dimensions": [
        {
          "raw": "1920x1080",
          "width": 1920,
          "height": 1080,
          "unit": null,
          "ratio": 1.78,
          "first_at": 7
        },
        {
          "raw": "2m x 3m",
          "width": 2,
          "height": 3,
          "unit": "m",
          "ratio": 0.67,
          "first_at": 25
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
    const push = (raw, w, h, unit, at) => {
      const ratio = h === 0 ? null : Math.round((w / h) * 100) / 100;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, width: w, height: h, unit: unit || null, ratio, first_at: at });
    };
    const NUM = "(\\d+(?:\\.\\d+)?)";
    const UNIT = "\\s?(m|cm|mm|km|in|ft|px)?";
    for (const m of v.text.matchAll(new RegExp(NUM + UNIT + "\\s?(?:x|X|\\*|\\u00d7)\\s?" + NUM + UNIT + "(?![a-zA-Z0-9])", "g"))) {
      const w = parseFloat(m[1]);
      const h = parseFloat(m[3]);
      if (w <= 0 || h <= 0) continue;
      let unit = m[2] || m[4] || null;
      if (unit && m[2] && m[4] && m[2] !== m[4]) continue;
      push(m[0].trim(), w, h, unit, m.index);
    }
    for (const m of v.text.matchAll(new RegExp(NUM + UNIT + "\\s+by\\s+" + NUM + UNIT + "(?![a-zA-Z0-9])", "gi"))) {
      const w = parseFloat(m[1]);
      const h = parseFloat(m[3]);
      if (w <= 0 || h <= 0) continue;
      let unit = m[2] || m[4] || null;
      if (unit && m[2] && m[4] && m[2] !== m[4]) continue;
      push(m[0].trim(), w, h, unit, m.index);
    }
    const dimensions = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { dimensions, count: dimensions.length } };
  },
};
