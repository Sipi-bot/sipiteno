// x402-extract-speeds: pull speed values out of text, offline.
// Fleet reports, sport logs and flight notes carry speeds like
// 90 km/h, 55 mph, 12 m/s or 18 knots. Send text= to get each
// speed found, deduplicated, with first-seen position, the raw
// text, its unit and a conversion to meters per second. Spelled
// forms work: kmh, kph, kilometers per hour, miles per hour,
// knots. Numbers without a speed unit stay out. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-speeds-preview.

export const extractSpeedsTool = {
  slug: "x402-extract-speeds",
  path: "/api/x402/x402-extract-speeds",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Speeds",
  tags: ["text", "data"],
  description:
    "Pull speed values out of text, offline. Fleet reports, sport logs and flight notes carry speeds like 90 km/h, 55 mph or 18 knots. text= returns each speed found, deduplicated, with first-seen position, the raw text, its unit and a conversion to meters per second. Spelled forms work too, such as kmh, kph, kilometers per hour and knots, and numbers without a speed unit stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-speeds-preview.",
  params: {
    text: { description: "Text to scan", example: "drove 90 km/h, cruised 55 mph, wind 12 knots" },
  },
  required: [],
  exampleQuery: { text: "drove 90 km/h, cruised 55 mph" },
  outputSchema: { type: "object", properties: { speeds: { type: "array" }, count: { type: "number" } }, required: ["speeds", "count"] },
  outputExample: {
      "speeds": [
        {
          "raw": "90 km/h",
          "value": 90,
          "unit": "kmh",
          "mps": 25,
          "first_at": 6
        },
        {
          "raw": "55 mph",
          "value": 55,
          "unit": "mph",
          "mps": 24.587,
          "first_at": 23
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
      kmh: ["km/h", "kmh", "kph", "kmph", "kilometers per hour", "kilometres per hour", "kilometer per hour", "kilometre per hour"],
      mph: ["mph", "mi/h", "miles per hour", "mile per hour"],
      mps: ["m/s", "mps", "meters per second", "metres per second", "meter per second", "metre per second"],
      knots: ["kn", "kt", "knots", "knot"],
      fts: ["ft/s", "fps", "feet per second", "foot per second"],
    };
    const TO_MPS = { kmh: 1 / 3.6, mph: 0.44704, mps: 1, knots: 0.514444, fts: 0.3048 };
    const unitOf = (word) => {
      const low = word.toLowerCase().replace(/\s+/g, " ").trim();
      for (const [key, words] of Object.entries(UNITS)) if (words.includes(low)) return key;
      return null;
    };
    const SPELLED = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100 };
    const parseNum = (word) => {
      const w = word.replace(/,\d{3}(?=\D|$)/g, (g) => g.slice(1)).replace(/,+$/, "");
      if (/^\d+(?:\.\d+)?$/.test(w)) return parseFloat(w);
      return SPELLED[w.toLowerCase()] ?? NaN;
    };
    const seen = new Map();
    const push = (raw, num, unit, at) => {
      if (Number.isNaN(num) || !unit) return;
      const mps = Math.round(num * TO_MPS[unit] * 1000) / 1000;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, value: num, unit, mps, first_at: at });
    };
    const UNIT_WORDS = "(kilometers? per hour|kilometres? per hour|miles? per hour|feet per second|meters? per second|metres? per second|km/?h|kmh|kmph|kph|mph|mi/h|m/s|ft/s|fps|kn|kt|knots?)";
    const specs = [
      new RegExp(`(\\d+(?:[.,]\\d+)?)\\s?(?:\\[[^\\]]*\\])?\\s?${UNIT_WORDS}\\b`, "gi"),
      new RegExp(`\\b(${Object.keys(SPELLED).join("|")})\\s+${UNIT_WORDS}\\b`, "gi"),
    ];
    for (const re of specs) {
      for (const m of v.text.matchAll(re)) {
        push(m[0].trim(), parseNum(m[1]), unitOf(m[2]), m.index);
      }
    }
    const speeds = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { speeds, count: speeds.length } };
  },
};
