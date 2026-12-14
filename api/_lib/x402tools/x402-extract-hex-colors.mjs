// x402-extract-hex-colors: pull hex color codes out of text, offline.
// Design briefs, CSS dumps and chat threads mention colors as
// #RRGGBB, short #RGB or with alpha #RRGGBBAA. Send text= to get
// each hex color found, deduplicated, with first-seen position,
// normalized to lowercase full form (short forms expanded) plus
// the raw form as written. Codes with alpha keep an alpha field.
// Use lowercase=0 to keep results exactly as written. No palette
// lookups, no network. Deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-hex-colors-preview.

export const extractHexColorsTool = {
  slug: "x402-extract-hex-colors",
  path: "/api/x402/x402-extract-hex-colors",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Hex Colors",
  tags: ["text", "dev"],
  description:
    "Pull hex color codes out of text, offline. Briefs, CSS dumps and threads mention colors as #RRGGBB, short #RGB or with alpha #RRGGBBAA. text= returns each hex color found, deduplicated, with first-seen position, normalized to lowercase full form with short forms expanded, plus the raw form. Codes with alpha keep an alpha field. lowercase=0 keeps results exactly as written. No palette lookups, no network. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-hex-colors-preview.",
  params: {
    text: { description: "Text to scan", example: "primary #1A2b3C, accent #f08, ghost rgba #11223344" },
    lowercase: { description: "0 = keep original case", example: "0" },
  },
  required: [],
  exampleQuery: { text: "primary #1A2b3C, accent #f08" },
  outputSchema: { type: "object", properties: { colors: { type: "array" }, count: { type: "number" } }, required: ["colors", "count"] },
  outputExample: {
      "colors": [
        {
          "hex": "#1a2b3c",
          "raw": "#1A2b3C",
          "first_at": 8
        },
        {
          "hex": "#ff0088",
          "raw": "#f08",
          "first_at": 24
        }
      ],
      "count": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    const lower = String(q?.lowercase ?? "1").trim() !== "0";
    return { ok: true, value: { text, lower } };
  },
  async run(v) {
    const seen = new Map();
    const re = /#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![0-9a-fA-F])/g;
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      const digits = m[1].toLowerCase();
      if (digits.length === 3 || digits.length === 4) {
        const full = [...digits].map((c) => c + c).join("");
        const key = full.slice(0, 6);
        if (seen.has(key)) continue;
        const item = { hex: v.lower ? "#" + full : raw, raw, first_at: m.index };
        if (digits.length === 4) item.alpha = full.slice(6);
        seen.set(key, item);
      } else {
        if (seen.has(digits.slice(0, 6))) continue;
        const item = { hex: v.lower ? "#" + digits : raw, raw, first_at: m.index };
        if (digits.length === 8) item.alpha = digits.slice(6);
        seen.set(digits.slice(0, 6), item);
      }
    }
    const colors = [...seen.values()];
    return { ok: true, result: { colors, count: colors.length } };
  },
};
