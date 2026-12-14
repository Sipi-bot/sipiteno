// x402-extract-elevations: pull elevation and altitude values
// out of text, offline. Hiking logs, flight notes and survey
// reports carry heights like 1,500 m above sea level, 3,000 ft
// elevation or altitude 25,000 ft. Send text= to get each value
// found, deduplicated, with first-seen position, the raw text,
// its unit and a conversion to meters. Requires an elevation or
// altitude context word nearby, so plain lengths stay out. No
// network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-elevations-preview.

export const extractElevationsTool = {
  slug: "x402-extract-elevations",
  path: "/api/x402/x402-extract-elevations",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Elevations",
  tags: ["text", "data"],
  description:
    "Pull elevation and altitude values out of text, offline. Hiking logs, flight notes and survey reports carry heights like 1,500 m above sea level or 3,000 ft elevation. text= returns each value found, deduplicated, with first-seen position, the raw text, its unit and a conversion to meters. Requires an elevation or altitude context word nearby, so plain lengths stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-elevations-preview.",
  params: {
    text: { description: "Text to scan", example: "summit at 1,500 m above sea level, cruise altitude 25,000 ft" },
  },
  required: [],
  exampleQuery: { text: "summit at 1,500 m above sea level" },
  outputSchema: { type: "object", properties: { elevations: { type: "array" }, count: { type: "number" } }, required: ["elevations", "count"] },
  outputExample: {
      "elevations": [
        {
          "raw": "1,500 m",
          "value": 1500,
          "unit": "m",
          "meters": 1500,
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
    const UNITS = {
      m: ["m", "meter", "meters", "metre", "metres"],
      km: ["km", "kilometer", "kilometers", "kilometre", "kilometres"],
      ft: ["ft", "foot", "feet"],
      yd: ["yd", "yard", "yards"],
    };
    const TO_M = { m: 1, km: 1000, ft: 0.3048, yd: 0.9144 };
    const unitOf = (word) => {
      const low = word.toLowerCase().replace(/\.+$/, "");
      for (const [key, words] of Object.entries(UNITS)) if (words.includes(low)) return key;
      return null;
    };
    const CTX_RE = /(above sea level|elevation|altitude|asl|msl|AGL|ceiling)/gi;
    const ctxRanges = [];
    for (const m of v.text.matchAll(CTX_RE)) {
      ctxRanges.push([m.index, m.index + m[0].length]);
    }
    const inCtx = (start, end) => ctxRanges.some(([a, b]) => (start >= a - 40 && start <= b) || (end >= a && end <= b + 15));
    const seen = new Map();
    const push = (raw, num, unit, at) => {
      if (Number.isNaN(num) || !unit) return;
      const meters = Math.round(num * TO_M[unit] * 100) / 100;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, value: num, unit, meters, first_at: at });
    };
    const UNIT_WORDS = "(kilometers?|kilometres?|meters?|metres?|feet|foot|yards?|km|m|ft|yd)";
    const numRe = new RegExp(`(\\d+(?:,\\d{3})*(?:\\.\\d+)?)\\s?${UNIT_WORDS}\\b(?![a-z])`, "gi");
    for (const m of v.text.matchAll(numRe)) {
      const num = parseFloat(m[1].replace(/,/g, ""));
      const unit = unitOf(m[2]);
      if (!inCtx(m.index, m.index + m[0].length)) continue;
      push(m[0].trim(), num, unit, m.index);
    }
    const elevations = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { elevations, count: elevations.length } };
  },
};
