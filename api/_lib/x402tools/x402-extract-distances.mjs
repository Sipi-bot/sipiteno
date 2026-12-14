// x402-extract-distances: pull distance values out of text,
// offline. Logistics notes, run logs and delivery tickets carry
// distances like 5 km, 3.2 miles, 150 m or 12,000 ft. Send text=
// to get each distance found, deduplicated, with first-seen
// position, the raw text, its unit and a conversion to meters.
// Common spellings work too: kilometers, miles, feet. Numbers
// without a distance unit stay out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-distances-preview.

export const extractDistancesTool = {
  slug: "x402-extract-distances",
  path: "/api/x402/x402-extract-distances",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Distances",
  tags: ["text", "data"],
  description:
    "Pull distance values out of text, offline. Logistics notes, run logs and delivery tickets carry distances like 5 km, 3.2 miles or 150 m. text= returns each distance found, deduplicated, with first-seen position, the raw text, its unit and a conversion to meters. Common spellings work too, such as kilometers and feet, and numbers without a distance unit stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-distances-preview.",
  params: {
    text: { description: "Text to scan", example: "ran 5 km, walked 3.2 miles, pool is 25 m long" },
  },
  required: [],
  exampleQuery: { text: "ran 5 km, walked 3.2 miles" },
  outputSchema: { type: "object", properties: { distances: { type: "array" }, count: { type: "number" } }, required: ["distances", "count"] },
  outputExample: {
      "distances": [
        {
          "raw": "5 km",
          "value": 5,
          "unit": "km",
          "meters": 5000,
          "first_at": 4
        },
        {
          "raw": "3.2 miles",
          "value": 3.2,
          "unit": "mi",
          "meters": 5149.9008,
          "first_at": 17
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
    const UNITS = {
      km: ["km", "kilometer", "kilometers", "kilometre", "kilometres"],
      m: ["m", "meter", "meters", "metre", "metres"],
      cm: ["cm", "centimeter", "centimeters", "centimetre", "centimetres"],
      mm: ["mm", "millimeter", "millimeters", "millimetre", "millimetres"],
      mi: ["mi", "mile", "miles"],
      ft: ["ft", "foot", "feet"],
      yd: ["yd", "yard", "yards"],
      in: ["in", "inch", "inches"],
    };
    const TO_M = { km: 1000, m: 1, cm: 0.01, mm: 0.001, mi: 1609.344, ft: 0.3048, yd: 0.9144, in: 0.0254 };
    const unitOf = (word) => {
      const low = word.toLowerCase().replace(/\.+$/, "");
      for (const [key, words] of Object.entries(UNITS)) if (words.includes(low)) return key;
      return null;
    };
    const SPELLED = {
      one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
      nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
      thirty: 30, forty: 40, fifty: 50, hundred: 100,
    };
    const parseNum = (word) => {
      const w = word.replace(/,\d{3}(?=\D|$)/g, (g) => g.slice(1)).replace(/,+$/, "");
      if (/^\d+(?:\.\d+)?$/.test(w)) return parseFloat(w);
      return SPELLED[w.toLowerCase()] ?? NaN;
    };
    const seen = new Map();
    const push = (raw, num, unit, at) => {
      if (Number.isNaN(num) || !unit) return;
      const meters = Math.round(num * TO_M[unit] * 10000) / 10000;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, value: num, unit, meters, first_at: at });
    };
    const UNIT_WORDS = "(kilometers?|kilometres?|meters?|metres?|centimeters?|millimeters?|miles?|feet|foot|yards?|inches?|km|mi|ft|yd|cm|mm|m)";
    const specs = [
      new RegExp(`(\\d+(?:[.,]\\d+)?)\\s?${UNIT_WORDS}\\b(?![a-z])`, "gi"),
      new RegExp(`\\b(${Object.keys(SPELLED).join("|")})\\s+${UNIT_WORDS}\\b`, "gi"),
    ];
    for (const re of specs) {
      for (const m of v.text.matchAll(re)) {
        push(m[0].trim(), parseNum(m[1]), unitOf(m[2].replace(/\.+$/, "")), m.index);
      }
    }
    const distances = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { distances, count: distances.length } };
  },
};
