// x402-extract-fractions: pull fractions out of text, offline.
// Recipes, blueprints and school notes carry fractions like 1/2,
// 3/4, 2 1/2 cups or spelled ones: three quarters. Send text= to
// get each fraction found, deduplicated, with first-seen
// position, the raw text, numerator and denominator, a decimal
// value and a simplified form. Whole numbers without a fraction
// part stay out, and a leading zero denominator is rejected. No
// network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-fractions-preview.

export const extractFractionsTool = {
  slug: "x402-extract-fractions",
  path: "/api/x402/x402-extract-fractions",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Fractions",
  tags: ["text", "data"],
  description:
    "Pull fractions out of text, offline. Recipes, blueprints and school notes carry fractions like 1/2, 3/4, 2 1/2 cups or spelled ones such as three quarters. text= returns each fraction found, deduplicated, with first-seen position, numerator and denominator, a decimal value and a simplified form. Plain whole numbers stay out and a zero denominator is rejected. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-fractions-preview.",
  params: {
    text: { description: "Text to scan", example: "use 1/2 cup, add 2 1/4 cups, three quarters done, not 7/1 alone" },
  },
  required: [],
  exampleQuery: { text: "use 1/2 cup, add 2 1/4 cups, three quarters done" },
  outputSchema: { type: "object", properties: { fractions: { type: "array" }, count: { type: "number" } }, required: ["fractions", "count"] },
  outputExample: {
      "fractions": [
        {
          "raw": "1/2",
          "numerator": 1,
          "denominator": 2,
          "decimal": 0.5,
          "simplified": "1/2",
          "first_at": 4
        },
        {
          "raw": "2 1/4",
          "numerator": 9,
          "denominator": 4,
          "decimal": 2.25,
          "simplified": "9/4",
          "first_at": 17
        },
        {
          "raw": "three quarters",
          "numerator": 3,
          "denominator": 4,
          "decimal": 0.75,
          "simplified": "3/4",
          "first_at": 29
        }
      ],
      "count": 3
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const SPELLED_FRACTIONS = {
      half: [1, 2], halves: [1, 2], quarter: [1, 4], quarters: [1, 4],
      third: [1, 3], thirds: [1, 3], fifth: [1, 5], fifths: [1, 5],
      sixth: [1, 6], sixths: [1, 6], eighth: [1, 8], eighths: [1, 8],
    };
    const SPELLED_NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
    const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
    const seen = new Map();
    const push = (raw, num, den, at) => {
      if (den === 0) return;
      const decimal = Math.round((num / den) * 10000) / 10000;
      const g = gcd(Math.abs(num), Math.abs(den)) || 1;
      const simplified = den === g ? String(num / g) : num / g + "/" + den / g;
      const key = raw.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { raw, numerator: num, denominator: den, decimal, simplified, first_at: at });
    };
    // mixed: 2 1/4 -> (2*4+1)/4 ; remember spans to skip inner duplicates
    const mixedSpans = [];
    for (const m of v.text.matchAll(/(\d+)\s(\d+)\/(\d+)\b/g)) {
      push(m[0].trim(), parseInt(m[1], 10) * parseInt(m[3], 10) + parseInt(m[2], 10), parseInt(m[3], 10), m.index);
      mixedSpans.push([m.index, m.index + m[0].length]);
    }
    for (const m of v.text.matchAll(/\b(\d+)\/(\d+)\b/g)) {
      // skip fractions inside a mixed span (1/4 within "2 1/4") and date-like triples (10/5/2026)
      if (mixedSpans.some(([a, b]) => m.index >= a && m.index < b)) continue;
      const after = v.text.slice(m.index + m[0].length, m.index + m[0].length + 2);
      if (/^\/\d/.test(after)) continue;
      push(m[0], parseInt(m[1], 10), parseInt(m[2], 10), m.index);
    }
    for (const m of v.text.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine)?\s?(half|halves|quarter|quarters|third|thirds|fifth|fifths|sixth|sixths|eighth|eighths)\b/gi)) {
      const [n, d] = SPELLED_FRACTIONS[m[2].toLowerCase()];
      const lead = m[1] ? (SPELLED_NUMS[m[1].toLowerCase()] || 1) : 1;
      push(m[0].trim(), lead * n, d, m.index);
    }
    const fractions = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { fractions, count: fractions.length } };
  },
};
