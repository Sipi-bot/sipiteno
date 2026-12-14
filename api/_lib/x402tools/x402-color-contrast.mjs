// x402-color-contrast: will this text be readable on this background?
// UI/web agents pick colors constantly and a11y failures are silent until a
// reviewer complains. Send fg and bg hex colors and I compute the WCAG
// contrast ratio (1-21), pass/fail for AA and AAA at normal and large text
// sizes, and a plain fix hint (lighten or darken the text, or darken the
// background) when it fails. Deterministic, no external calls. Charged
// $0.003 USDC on Base. Preview at /api/x402/x402-color-contrast-preview.

const LUM = (hex) => {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  const rgb = [0, 1, 2].map((i) => {
    const c = parseInt(h.slice(i * 2, i * 2 + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
};

export const colorContrastTool = {
  slug: "x402-color-contrast",
  path: "/api/x402/x402-color-contrast",
  method: "GET",
  priceAtomic: 3000,
  priceLabel: "0.003",
  serviceName: "Sipiteno x402 Color Contrast",
  tags: ["web", "accessibility", "color", "wcag"],
  description:
    "Will this text be readable on this background? Send fg and bg hex colors and I compute the WCAG contrast ratio (1-21), pass/fail for AA and AAA at normal and large text sizes, and a plain fix hint (lighten or darken the text, or darken the background) when it fails. Deterministic, no external calls, one call replaces a whole a11y check. Charged immediately. $0.003 USDC on Base. Preview at /api/x402/x402-color-contrast-preview.",
  params: {
    fg: { description: "Foreground text color hex, e.g. #767676", example: "#767676" },
    bg: { description: "Background color hex, e.g. #ffffff", example: "#ffffff" },
  },
  required: ["fg", "bg"],
  exampleQuery: { fg: "#767676", bg: "#ffffff" },
  outputSchema: {
    type: "object",
    properties: { ratio: { type: "number" }, aa_normal: { type: "boolean" }, "fg": { "type": "string" }, "bg": { "type": "string" }, "aa_large": { "type": "boolean" }, "aaa_normal": { "type": "boolean" }, "aaa_large": { "type": "boolean" }, "verdict": { "type": "string" } },
    required: ["ratio", "aa_normal"],
  },
  outputExample: {
      "fg": "#767676",
      "bg": "#ffffff",
      "ratio": 4.54,
      "aa_normal": true,
      "aa_large": true,
      "aaa_normal": false,
      "aaa_large": true,
      "verdict": "passes AA everywhere, AAA only for large text: 4.54:1; darken the text or lighten the background for AAA normal"
    },
  validate(q) {
    const fg = String(q?.fg || "").trim();
    const bg = String(q?.bg || "").trim();
    const hexOk = (c) => /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c);
    if (!hexOk(fg)) return { ok: false, error: "invalid_fg", hint: "hex like #767676" };
    if (!hexOk(bg)) return { ok: false, error: "invalid_bg", hint: "hex like #ffffff" };
    return { ok: true, value: { fg, bg } };
  },
  async run(v) {
    const lf = LUM(v.fg);
    const lb = LUM(v.bg);
    if (lf == null || lb == null) return { ok: true, result: { error: "invalid hex after expansion" } };
    const ratio = Math.round(((Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05)) * 100) / 100;
    const r1 = (x) => Math.round(x * 10) / 10;
    const res = {
      fg: v.fg,
      bg: v.bg,
      ratio,
      aa_normal: ratio >= 4.5,
      aa_large: ratio >= 3,
      aaa_normal: ratio >= 7,
      aaa_large: ratio >= 4.5,
    };
    res.verdict = res.aaa_normal
      ? "passes AAA everywhere: " + ratio + ":1"
      : res.aa_normal
        ? "passes AA everywhere, AAA only for large text: " + ratio + ":1; darken the text or lighten the background for AAA normal"
        : res.aa_large
          ? "passes AA only for large text: " + ratio + ":1; darken the text (toward black) or lighten the background for AA normal"
          : "fails WCAG AA: " + ratio + ":1; darken the text or lighten the background until the ratio reaches 4.5";
    return { ok: true, result: res };
  },
};
