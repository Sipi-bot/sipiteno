// x402-extract-volumes: pull volume values out of text, offline.
// Recipes, fuel logs and lab notes carry volumes like 2 L, 500 ml,
// 1.5 gallons or 8 oz. Send text= to get each volume found,
// deduplicated, with first-seen position, the raw text, its unit
// and a conversion to liters. Spelled units work too: liters,
// gallons, quarts, pints, cups, fluid ounces, tablespoons,
// teaspoons. Numbers without a volume unit stay out. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-volumes-preview.

export const extractVolumesTool = {
  slug: "x402-extract-volumes",
  path: "/api/x402/x402-extract-volumes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Volumes",
  tags: ["text", "data"],
  description:
    "Pull volume values out of text, offline. Recipes, fuel logs and lab notes carry volumes like 2 L, 500 ml or 1.5 gallons. text= returns each volume found, deduplicated, with first-seen position, the raw text, its unit and a conversion to liters. Spelled units work too, such as liters, gallons, quarts, pints, cups and fluid ounces, and numbers without a volume unit stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-volumes-preview.",
  params: {
    text: { description: "Text to scan", example: "add 500 ml water, 2 cups flour, 1.5 gallons" },
  },
  required: [],
  exampleQuery: { text: "add 500 ml water, 2 cups flour" },
  outputSchema: { type: "object", properties: { volumes: { type: "array" }, count: { type: "number" } }, required: ["volumes", "count"] },
  outputExample: {
      "volumes": [
        {
          "raw": "500 ml",
          "value": 500,
          "unit": "ml",
          "liters": 0.5,
          "first_at": 4
        },
        {
          "raw": "2 cups",
          "value": 2,
          "unit": "cup",
          "liters": 0.48,
          "first_at": 18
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
      l: ["l", "liter", "liters", "litre", "litres"],
      ml: ["ml", "milliliter", "milliliters", "millilitre", "millilitres"],
      cl: ["cl", "centiliter", "centiliters", "centilitre", "centilitres"],
      m3: ["m3", "cubic meter", "cubic meters", "cubic metre", "cubic metres"],
      gal: ["gal", "gallon", "gallons"],
      qt: ["qt", "quart", "quarts"],
      pt: ["pt", "pint", "pints"],
      cup: ["cup", "cups"],
      floz: ["fl oz", "floz", "fluid ounce", "fluid ounces", "ounce", "ounces"],
      tbsp: ["tbsp", "tablespoon", "tablespoons"],
      tsp: ["tsp", "teaspoon", "teaspoons"],
    };
    const TO_L = { l: 1, ml: 0.001, cl: 0.01, m3: 1000, gal: 3.785412, qt: 0.946353, pt: 0.473176, cup: 0.24, floz: 0.0295735, tbsp: 0.0147868, tsp: 0.00492892 };
    const unitOf = (word) => {
      const low = word.toLowerCase().replace(/\.+$/, "").trim();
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
      const liters = Math.round(num * TO_L[unit] * 10000) / 10000;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, value: num, unit, liters, first_at: at });
    };
    const UNIT_WORDS = "(liters?|litres?|milliliters?|millilitres?|centiliters?|cubic meters?|cubic metres?|gallons?|quarts?|pints?|cups?|fluid ounces?|tablespoons?|teaspoons?|fl oz|floz|ml|cl|m3|l)";
    const specs = [
      new RegExp(`(\\d+(?:[.,]\\d+)?)\\s?${UNIT_WORDS}\\b(?![a-z])`, "gi"),
      new RegExp(`\\b(${Object.keys(SPELLED).join("|")})\\s+${UNIT_WORDS}\\b`, "gi"),
    ];
    for (const re of specs) {
      for (const m of v.text.matchAll(re)) {
        push(m[0].trim(), parseNum(m[1]), unitOf(m[2].replace(/\.+$/, "")), m.index);
      }
    }
    const volumes = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { volumes, count: volumes.length } };
  },
};
