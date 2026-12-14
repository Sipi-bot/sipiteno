// x402-extract-roman-numerals: pull Roman numerals out of text, offline.
// Legal docs, book chapters, movie titles and outlines carry
// numerals like XIV, MCMXCIV or chapter "V." Send text= to get
// each Roman numeral found, deduplicated, with first-seen
// position and its decimal value. Grammar is validated strictly
// (standard subtractive pairs only), so DIM or IL are not
// matches, and lowercase text like "mix" stays out. Uppercase
// words that happen to be valid numerals (MIX = 1009) count as
// numerals by design. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-roman-numerals-preview.

export const extractRomanNumeralsTool = {
  slug: "x402-extract-roman-numerals",
  path: "/api/x402/x402-extract-roman-numerals",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Roman Numerals",
  tags: ["text", "data"],
  description:
    "Pull Roman numerals out of text, offline. Legal docs, book chapters, movie titles and outlines carry numerals like XIV, MCMXCIV or chapter V. text= returns each Roman numeral found, deduplicated, with first-seen position and its decimal value. Grammar is validated canonically with standard subtractive pairs only, so DIM, IL and IXI are not matches, and lowercase text stays out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-roman-numerals-preview.",
  params: {
    text: { description: "Text to scan", example: "Chapter XIV, year MCMXCIV, section V." },
  },
  required: [],
  exampleQuery: { text: "Chapter XIV, year MCMXCIV" },
  outputSchema: { type: "object", properties: { numerals: { type: "array" }, count: { type: "number" } }, required: ["numerals", "count"] },
  outputExample: {
      "numerals": [
        {
          "numeral": "XIV",
          "value": 14,
          "first_at": 8
        },
        {
          "numeral": "MCMXCIV",
          "value": 1994,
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
    const VAL = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
    const seen = new Map();
    for (const m of v.text.matchAll(/(?<![A-Za-z])[IVXLCDM]+(?![A-Za-z])/g)) {
      const s = m[0];
      const prev = v.text[m.index - 1];
      const next = v.text[m.index + s.length];
      const okSingle = s.length === 1 && (prev === "." || next === ".");
      if (s.length < 2 && !okSingle) continue;
      // canonical Roman grammar: M{0,4} then hundreds/tens/units with
      // standard subtractive pairs only, so DIM, IL and IXI are out.
      if (!/^M{0,4}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s)) continue;
      let value = 0;
      for (let i = 0; i < s.length; i++) {
        const cur = VAL[s[i]];
        const nxt = i + 1 < s.length ? VAL[s[i + 1]] : 0;
        if (nxt > cur) {
          value += nxt - cur;
          i++;
        } else {
          value += cur;
        }
      }
      const key = s;
      if (seen.has(key)) continue;
      seen.set(key, { numeral: s, value, first_at: m.index });
    }
    const numerals = [...seen.values()];
    return { ok: true, result: { numerals, count: numerals.length } };
  },
};
