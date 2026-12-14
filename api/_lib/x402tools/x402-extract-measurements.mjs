// x402-extract-measurements: pull quantity+unit pairs out of text, offline.
// Recipes, spec sheets and logs write measurements as 5kg, 12.5
// km, 90 mph, 3°C or 2 l. Send text= to get each measurement
// found, deduplicated, with first-seen position, the value as a
// number and the unit as written, plus a canonical family and
// unit (weight->kg, length->m, volume->l, temperature->c,
// speed->km/h). Simple conversions to the canonical unit are
// included where they are exact (m->km, g->kg, ml->l, F->C). No
// network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-measurements-preview.

export const extractMeasurementsTool = {
  slug: "x402-extract-measurements",
  path: "/api/x402/x402-extract-measurements",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Measurements",
  tags: ["text", "data"],
  description:
    "Pull quantity+unit pairs from text, offline. Recipes, specs and logs write measurements as 5kg, 12.5 km, 90 mph or 3°C. text= returns each measurement found, deduplicated, with first-seen position, numeric value and unit as written, plus a canonical family, unit and exact conversion (weight->kg, length->m, volume->l, F->C). Product codes like m1 ignored. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-measurements-preview.",
  params: {
    text: { description: "Text to scan", example: "5kg flour, 12.5 km run, 90 mph, 3°C, 250 ml" },
  },
  required: [],
  exampleQuery: { text: "5kg flour, 12.5 km run" },
  outputSchema: { type: "object", properties: { measurements: { type: "array" }, count: { type: "number" } }, required: ["measurements", "count"] },
  outputExample: {
      "measurements": [
        {
          "value": 5,
          "unit": "kg",
          "family": "weight",
          "canonical_unit": "kg",
          "first_at": 0,
          "canonical_value": 5
        },
        {
          "value": 12.5,
          "unit": "km",
          "family": "length",
          "canonical_unit": "m",
          "first_at": 11,
          "canonical_value": 12500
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
    const UNIT_RE = "kg|km|kph|kmh|km/h|mph|mi|cm|mm|km2|°F|°C|°f|°c|lbs?|oz|ft|in|ml|cl|dl|l|g|m|s|C|F";
    const re = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s?(${UNIT_RE})(?![A-Za-z0-9])`, "g");
    const CANON = {
      kg: ["weight", "kg", 1], g: ["weight", "kg", 0.001], lbs: ["weight", "kg", 0.45359237], lb: ["weight", "kg", 0.45359237], oz: ["weight", "kg", 0.028349523125],
      km: ["length", "m", 1000], m: ["length", "m", 1], cm: ["length", "m", 0.01], mm: ["length", "m", 0.001], mi: ["length", "m", 1609.344], ft: ["length", "m", 0.3048], in: ["length", "m", 0.0254],
      l: ["volume", "l", 1], ml: ["volume", "l", 0.001], cl: ["volume", "l", 0.01], dl: ["volume", "l", 0.1],
      "°c": ["temperature", "c", 1], "°f": ["temperature", "c", null], c: ["temperature", "c", 1], f: ["temperature", "c", null],
      mph: ["speed", "km/h", 1.609344], "km/h": ["speed", "km/h", 1], kph: ["speed", "km/h", 1],
    };
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      const value = Number(m[1].replace(",", "."));
      const unitRaw = m[2];
      const unitKey = unitRaw.toLowerCase();
      const fam = CANON[unitKey];
      if (!fam || Number.isNaN(value)) continue;
      const key = value + ":" + unitKey;
      if (seen.has(key)) continue;
      const item = { value, unit: unitRaw, family: fam[0], canonical_unit: fam[1], first_at: m.index };
      if (fam[2] === null) {
        item.canonical_value = Math.round(((value - 32) * 5 / 9) * 100) / 100;
      } else {
        item.canonical_value = Math.round(value * fam[2] * 1e6) / 1e6;
      }
      seen.set(key, item);
    }
    const measurements = [...seen.values()];
    return { ok: true, result: { measurements, count: measurements.length } };
  },
};
