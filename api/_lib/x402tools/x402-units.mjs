// x402-units: unit conversion across length, mass,
// temperature, volume and speed. Agents doing engineering,
// cooking, travel and e-commerce math need exact conversions
// without pulling in whole libraries. Fully offline math, no
// upstream API, so it never rate-limits. Charged $0.002 USDC
// on Base. Preview at /api/x402/x402-units-preview.

const FACTORS = {
  length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254, nmi: 1852 },
  mass: { kg: 1, g: 0.001, mg: 0.000001, t: 1000, lb: 0.45359237, oz: 0.028349523125, st: 6.35029318 },
  volume: { l: 1, ml: 0.001, m3: 1000, gal: 3.785411784, qt: 0.946352946, pt: 0.473176473, cup: 0.2365882365, floz: 0.0295735295625 },
  speed: { "m/s": 1, "km/h": 0.2777777778, mph: 0.44704, kn: 0.5144444444, "ft/s": 0.3048 },
  area: { m2: 1, km2: 1000000, cm2: 0.0001, ha: 10000, acre: 4046.8564224, ft2: 0.09290304, in2: 0.00064516 },
};
const TEMP = { c: "C", f: "F", k: "K" };
const ALIASES = { meters: "m", metre: "m", meter: "m", kilometers: "km", kilometerss: "km", kilometres: "km", grams: "g", kilograms: "kg", miles: "mi", feet: "ft", foot: "ft", inches: "in", inch: "in", celsius: "c", fahrenheit: "f", kelvin: "k", liters: "l", litres: "l", gallons: "gal", celsiusc: "c" };

function norm(u) {
  const k = String(u).toLowerCase().replace(/\s+/g, "");
  return ALIASES[k] || k;
}
function toCelsius(v, u) { return u === "c" ? v : u === "f" ? (v - 32) * 5 / 9 : v - 273.15; }
function fromCelsius(v, u) { return u === "c" ? v : u === "f" ? v * 9 / 5 + 32 : v + 273.15; }

export const unitsTool = {
  slug: "x402-units",
  path: "/api/x402/x402-units",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Units",
  tags: ["math", "engineering", "cooking"],
  description:
    "Unit conversion, offline: length, mass, volume, speed, area and temperature. Send category=length&from=mi&to=km&value=100. Common aliases accepted (miles, feet, celsius). Lists all categories and codes with list=1. $0.002 USDC on Base. Preview at /api/x402/x402-units-preview.",
  params: {
    category: { description: "length, mass, volume, speed, area or temperature" },
    from: { description: "source unit code, e.g. mi" },
    to: { description: "target unit code, e.g. km" },
    value: { description: "amount to convert" },
    list: { description: "send list=1 to get all categories and unit codes" },
  },
  required: ["category", "from", "to", "value"],
  exampleQuery: { category: "length", from: "mi", to: "km", value: "100" },
  outputSchema: { type: "object", properties: { converted: { type: "number" }, "category": { "type": "string" }, "from": { "type": "string" }, "to": { "type": "string" }, "value": { "type": "number" } }, required: ["converted"] },
  outputExample: {
      "category": "length",
      "from": "mi",
      "to": "km",
      "value": 100,
      "converted": 160.9344
    },
  validate(q) {
    if (q?.list) return { ok: true, value: { mode: "list" } };
    const cat = String(q?.category ?? "").toLowerCase().trim();
    const from = norm(q?.from), to = norm(q?.to);
    const value = Number(q?.value);
    if (cat === "temperature") {
      if (!TEMP[from] || !TEMP[to]) return { ok: false, error: "bad_temperature_unit", hint: "c, f or k" };
    } else {
      if (!FACTORS[cat]) return { ok: false, error: "bad_category", categories: Object.keys(FACTORS).concat(["temperature"]) };
      if (!FACTORS[cat][from]) return { ok: false, error: "bad_from_unit", valid: Object.keys(FACTORS[cat]).slice(0, 10) };
      if (!FACTORS[cat][to]) return { ok: false, error: "bad_to_unit", valid: Object.keys(FACTORS[cat]).slice(0, 10) };
    }
    if (!Number.isFinite(value)) return { ok: false, error: "bad_value" };
    return { ok: true, value: { mode: "convert", category: cat, from, to, value } };
  },
  async run(v) {
    if (v.mode === "list") return { ok: true, result: { categories: { ...FACTORS, temperature: Object.keys(TEMP) } } };
    let converted;
    if (v.category === "temperature") converted = fromCelsius(toCelsius(v.value, v.from), v.to);
    else converted = (v.value * FACTORS[v.category][v.from]) / FACTORS[v.category][v.to];
    return { ok: true, result: { category: v.category, from: v.from, to: v.to, value: v.value, converted: Math.round(converted * 1e9) / 1e9 } };
  },
};
