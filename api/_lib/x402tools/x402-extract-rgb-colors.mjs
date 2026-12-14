// x402-extract-rgb-colors: pull rgb()/rgba() colors out of text, offline.
// CSS dumps, design docs and threads write colors as rgb(255, 0,
// 128) or rgba(26, 43, 60, 0.5), sometimes with percent syntax
// rgb(50%, 25%, 60%). Send text= to get each rgb color found,
// deduplicated, with first-seen position, r/g/b values, a hex
// form and an alpha field when present. Out-of-range channels are
// reported with a clamped flag instead of failing, so messy input
// still yields every color it contains. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-rgb-colors-preview.

export const extractRgbColorsTool = {
  slug: "x402-extract-rgb-colors",
  path: "/api/x402/x402-extract-rgb-colors",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract RGB Colors",
  tags: ["text", "dev"],
  description:
    "Pull rgb()/rgba() colors from text, offline. CSS dumps and docs write colors as rgb(255, 0, 128), rgba(26, 43, 60, 0.5) or rgb(50%, 25%, 60%). text= returns each color found, deduplicated, with first-seen position, r/g/b values, a hex form and alpha when present. Out-of-range channels come back clamped and flagged, so messy input still yields every color. Percent syntax accepted. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-rgb-colors-preview.",
  params: {
    text: { description: "Text to scan", example: "bg rgb(26, 43, 60) fg rgba(255,0,128,0.5)" },
  },
  required: [],
  exampleQuery: { text: "bg rgb(26, 43, 60) fg rgba(255,0,128,0.5)" },
  outputSchema: { type: "object", properties: { colors: { type: "array" }, count: { type: "number" } }, required: ["colors", "count"] },
  outputExample: {
      "colors": [
        {
          "rgb": [
            26,
            43,
            60
          ],
          "hex": "#1a2b3c",
          "first_at": 3
        },
        {
          "rgb": [
            255,
            0,
            128
          ],
          "hex": "#ff0080",
          "first_at": 22,
          "alpha": 0.5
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
    const ch = "\\s*(-?\\d{1,3}(?:\\.\\d+)?%?)\\s*";
    const re = new RegExp(`rgba?\\(${ch},${ch},${ch}(?:,\\s*(\\d?(?:\\.\\d+)?|\\d{1,3}(?:\\.\\d+)?%))?\\s*\\)`, "gi");
    for (const m of v.text.matchAll(re)) {
      const to255 = (s) => (s.endsWith("%") ? Math.round((parseFloat(s) / 100) * 255) : Math.round(parseFloat(s)));
      const raw = m[0];
      const rgb = [to255(m[1]), to255(m[2]), to255(m[3])];
      let alpha;
      if (m[4] !== undefined) {
        alpha = m[4].endsWith("%") ? Math.round((parseFloat(m[4]) / 100) * 100) / 100 : Math.round(parseFloat(m[4]) * 100) / 100;
      }
      const clamped = rgb.some((x) => x < 0 || x > 255) || (alpha !== undefined && (alpha < 0 || alpha > 1));
      rgb[0] = Math.min(255, Math.max(0, rgb[0]));
      rgb[1] = Math.min(255, Math.max(0, rgb[1]));
      rgb[2] = Math.min(255, Math.max(0, rgb[2]));
      if (alpha !== undefined) alpha = Math.min(1, Math.max(0, alpha));
      const hex = "#" + rgb.map((x) => x.toString(16).padStart(2, "0")).join("");
      const key = hex + (alpha !== undefined ? "@" + alpha : "");
      if (seen.has(key)) continue;
      const item = { rgb, hex, first_at: m.index, ...(alpha !== undefined ? { alpha } : {}) };
      if (clamped) item.clamped = true;
      seen.set(key, item);
    }
    const colors = [...seen.values()];
    return { ok: true, result: { colors, count: colors.length } };
  },
};
