// x402-extract-temperatures: pull temperature readings out of
// text, offline. Weather reports, IoT logs and recipes mix units:
// 23C, 75F, 300 K, "minus five degrees Celsius". Send text= to
// get each reading found, deduplicated, with first-seen position,
// the raw text, its unit and conversions to the other two units
// rounded to 1 decimal. Word forms (Celsius, Fahrenheit, kelvin,
// "minus", "degrees") parse too. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-temperatures-preview.

export const extractTemperaturesTool = {
  slug: "x402-extract-temperatures",
  path: "/api/x402/x402-extract-temperatures",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Temperatures",
  tags: ["text", "data"],
  description:
    "Pull temperature readings out of text, offline. Weather reports, IoT logs and recipes mix units: 23C, 75F, 300 K, minus five degrees Celsius. text= returns each reading found, deduplicated, with first-seen position, the raw text, its unit and conversions to the other two units rounded to 1 decimal. Word forms parse too: Celsius, Fahrenheit, kelvin, minus, degrees. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-temperatures-preview.",
  params: {
    text: { description: "Text to scan", example: "today 23C in Kyiv, 75F in Miami, lab at 300 K" },
  },
  required: [],
  exampleQuery: { text: "23C in Kyiv, 75F in Miami" },
  outputSchema: { type: "object", properties: { readings: { type: "array" }, count: { type: "number" } }, required: ["readings", "count"] },
  outputExample: {
      "readings": [
        {
          "raw": "23C",
          "value": 23,
          "unit": "celsius",
          "celsius": 23,
          "fahrenheit": 73.4,
          "kelvin": 296.2,
          "first_at": 0
        },
        {
          "raw": "75F",
          "value": 75,
          "unit": "fahrenheit",
          "celsius": 23.9,
          "fahrenheit": 75,
          "kelvin": 297,
          "first_at": 13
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
    const UNIT_WORDS = {
      celsius: "celsius", centigrade: "celsius", "°c": "celsius", c: "celsius",
      fahrenheit: "fahrenheit", "°f": "fahrenheit", f: "fahrenheit",
      kelvin: "kelvin", k: "kelvin",
    };
    const seen = new Map();
    const convert = (val, unit) => {
      const c = unit === "celsius" ? val : unit === "fahrenheit" ? ((val - 32) * 5) / 9 : val - 273.15;
      return {
        celsius: Math.round(c * 10) / 10,
        fahrenheit: Math.round(((c * 9) / 5 + 32) * 10) / 10,
        kelvin: Math.round((c + 273.15) * 10) / 10,
      };
    };
    const SPELLED = {
      zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
      eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15,
      twenty: 20, twentyfive: 25, thirty: 30, forty: 40, fifty: 50,
    };
    const SPELLED_RE = Object.keys(SPELLED).join("|");
    const specs = [
      { re: /(-?\d+(?:\.\d+)?)\s?(?:°\s?)?([CFK])(?![A-Za-z])/gi },
      { re: /(-?\d+(?:\.\d+)?)\s?(?:degrees?\s+)?(celsius|centigrade|fahrenheit|kelvin)/gi },
      { re: /(minus\s+)?(\d+(?:\.\d+)?)\s?(?:degrees?\s+)?(celsius|centigrade|fahrenheit|kelvin)/gi },
      { re: new RegExp(`(minus\\s+)?(${SPELLED_RE})\\s?(?:degrees?\\s+)?(celsius|centigrade|fahrenheit|kelvin)`, "gi") },
    ];
    for (const { re } of specs) {
      for (const m of v.text.matchAll(re)) {
        let raw = m[0];
        let num;
        let unitWord;
        if (m[3] !== undefined) {
          const spelled = SPELLED[m[2].toLowerCase().replace(/\s+/g, "")];
          const factor = m[1] || spelled !== undefined && /^minus/i.test(v.text.slice(Math.max(0, m.index - 8), m.index)) || /minus/i.test(m[1] || "") ? -1 : 1;
          num = (spelled !== undefined ? spelled : parseFloat(m[2])) * (m[1] ? -1 : 1);
          if (m[1] === undefined && spelled !== undefined && /minus/i.test(v.text.slice(Math.max(0, m.index - 8), m.index))) {
            num = -num;
          }
          unitWord = m[3];
          raw = m[0];
        } else if (/(celsius|centigrade|fahrenheit|kelvin)/i.test(m[0])) {
          num = parseFloat(m[1]);
          unitWord = m[2];
          if (/\bminus\b/i.test(v.text.slice(Math.max(0, m.index - 8), m.index))) {
            num = -num;
            raw = "minus " + raw;
          }
        } else {
          num = parseFloat(m[1]);
          unitWord = m[2];
        }
        const unit = UNIT_WORDS[unitWord.toLowerCase()];
        if (unit === undefined || Number.isNaN(num)) continue;
        const conv = convert(num, unit);
        const value = unit === "celsius" ? conv.celsius : unit === "fahrenheit" ? conv.fahrenheit : conv.kelvin;
        const key = value + ":" + unit + ":" + raw.toLowerCase();
        if (seen.has(key)) continue;
        seen.set(key, { raw, value: num, unit, ...conv, first_at: m.index });
      }
    }
    const readings = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { readings, count: readings.length } };
  },
};
