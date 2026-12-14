// x402-color-convert: hex, rgb and hsl color conversions, offline.
// Agents styling charts, emails or generated pages juggle color formats.
// Send hex= like #ff8800, rgb= like 255,136,0 or hsl= like 32,100,50 and
// get the same color in all three formats. Accepts hex with or without
// the #, 3-digit shorthand like #f80, rgb values 0-255 and hsl where
// degrees can exceed 360 and saturation/lightness are 0-100. Determin-
// istic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-color-convert-preview.

const HEX3 = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const HEX6 = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, Math.round(l * 100)];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

export const colorConvertTool = {
  slug: "x402-color-convert",
  path: "/api/x402/x402-color-convert",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Color Convert",
  tags: ["dev", "design"],
  description:
    "Hex, rgb and hsl color conversions, offline. hex= like #ff8800, rgb= like 255,136,0 or hsl= like 32,100,50 returns the same color in all three formats. 3-digit hex shorthand like #f80 works, rgb values are 0-255 and hsl takes degrees 0-360 with saturation and lightness 0-100. Useful when styling charts, emails or generated pages with one consistent palette. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-color-convert-preview.",
  params: {
    hex: { description: "Hex color, e.g. #ff8800 or #f80", example: "#ff8800" },
    rgb: { description: "Comma rgb, e.g. 255,136,0", example: "255,136,0" },
    hsl: { description: "Comma hsl, e.g. 32,100,50", example: "32,100,50" },
  },
  required: [],
  exampleQuery: { hex: "#f80" },
  outputSchema: { type: "object", properties: { hex: { type: "string" }, rgb: { type: "array" }, "hsl": { "type": "array" } }, required: ["hex", "rgb", "hsl"] },
  outputExample: {
      "hex": "#ff8800",
      "rgb": [
        255,
        136,
        0
      ],
      "hsl": [
        32,
        100,
        50
      ]
    },
  validate(q) {
    const toRgb = () => {
      if (q?.hex !== undefined && String(q.hex).trim() !== "") {
        const h = String(q.hex).trim();
        let m = h.match(HEX6) || h.match(HEX3);
        if (!m) return { ok: false, error: "invalid_hex" };
        const v = m.slice(1).map((x) => x.length === 1 ? parseInt(x + x, 16) : parseInt(x, 16));
        return { rgb: v };
      }
      if (q?.rgb !== undefined && String(q.rgb).trim() !== "") {
        const v = String(q.rgb).split(",").map((x) => Number(x.trim()));
        if (v.length !== 3 || v.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return { ok: false, error: "invalid_rgb" };
        return { rgb: v };
      }
      if (q?.hsl !== undefined && String(q.hsl).trim() !== "") {
        const v = String(q.hsl).split(",").map((x) => Number(x.trim()));
        if (v.length !== 3 || !v.every(Number.isFinite)) return { ok: false, error: "invalid_hsl" };
        const [h, s, l] = v;
        if (h < 0 || h >= 360 || s < 0 || s > 100 || l < 0 || l > 100) return { ok: false, error: "invalid_hsl" };
        return { rgb: hslToRgb(h, s, l) };
      }
      return { ok: false, error: "missing_input", hint: "hex= or rgb= or hsl=" };
    };
    const r = toRgb();
    if (r.ok === false) return r;
    return { ok: true, value: { rgb: r.rgb } };
  },
  async run(v) {
    const [r, g, b] = v.rgb;
    const hex = "#" + v.rgb.map((n) => n.toString(16).padStart(2, "0")).join("");
    const [h, s, l] = rgbToHsl(r, g, b);
    return { ok: true, result: { hex, rgb: [r, g, b], hsl: [h, s, l] } };
  },
};
