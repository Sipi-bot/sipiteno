// x402-roman-convert: convert between Roman numerals and
// integers, offline. Years, chapter numbers, monarch names
// ("Elizabeth II"), and build versions use Roman numerals.
// Send roman=XIV to get 14, or arabic=2024 to get MMXXIV.
// Subtractive notation (IV, IX, XL, XC, CD, CM) parses
// correctly; invalid forms like IIII, VX or IC are rejected
// with roman_invalid. Range 1-3999. Deterministic, no network.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-roman-convert-preview.

export const romanConvertTool = {
  slug: "x402-roman-convert",
  path: "/api/x402/x402-roman-convert",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Roman Convert",
  tags: ["numbers", "text"],
  description:
    "Convert between Roman numerals and integers, offline. Years, chapter numbers, monarch names and build versions use Roman numerals. Send roman=XIV to get 14, or arabic=2024 to get MMXXIV. Subtractive notation (IV, IX, XL, XC, CD, CM) parses correctly; invalid forms like IIII, VX or IC are rejected with roman_invalid. Range 1-3999. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-roman-convert-preview.",
  params: {
    roman: { description: "Roman numeral to parse", example: "XIV" },
    arabic: { description: "Integer to convert", example: "2024" },
  },
  required: [],
  exampleQuery: { roman: "XIV" },
  outputSchema: { type: "object", properties: { roman: { type: "string" }, value: { type: "number" } }, required: ["value"] },
  outputExample: {
      "value": 14,
      "roman": "XIV"
    },
  validate(q) {
    if (q?.roman !== undefined && q?.roman !== "") {
      const r = String(q.roman).trim().toUpperCase().replace(/\s+/g, "");
      if (!/^[IVXLCDM]+$/.test(r)) return { ok: false, error: "roman_invalid_chars" };
      return { ok: true, value: { roman: r } };
    }
    const n = Number(q?.arabic);
    if (!Number.isInteger(n) || n < 1 || n > 3999) return { ok: false, error: "arabic_out_of_range" };
    return { ok: true, value: { arabic: n } };
  },
  async run(v) {
    const ROMAN = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    if (v.arabic !== undefined) {
      let n = v.arabic, out = "";
      for (const [num, sym] of ROMAN) while (n >= num) { out += sym; n -= num; }
      return { ok: true, result: { value: v.arabic, roman: out } };
    }
    const r = v.roman;
    // strict-form validation: each char rank must be < next char rank*10 and not repeat more
    const VAL = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
    // reject invalid subtractive/sub-repetition patterns
    if (/IIII|VVVV|XXXX|LLLL|CCCC|DDDD|MMMM|VX|VL|VC|VD|VM|LC|LD|LM|XD|XM|IL|IC|ID|IM/.test(r))
      return { ok: false, status: 400, error: "roman_invalid", body: { input: r } };
    let total = 0, prev = 0, prevCount = 0;
    for (let i = r.length - 1; i >= 0; i--) {
      const val = VAL[r[i]];
      if (val < prev) { total -= val; if (prevCount > 1) return { ok: false, status: 400, error: "roman_invalid", body: { input: r } }; }
      else total += val;
      prevCount = val === prev ? prevCount + 1 : 1;
      prev = Math.max(prev, val);
    }
    if (total < 1 || total > 3999) return { ok: false, status: 400, error: "roman_out_of_range", body: { input: r } };
    // roundtrip check: canonical form must match input (catches IIV, VV etc.)
    let n = total, canon = "";
    for (const [num, sym] of ROMAN) while (n >= num) { canon += sym; n -= num; }
    if (canon !== r) return { ok: false, status: 400, error: "roman_invalid", body: { input: r, canonical: canon } };
    return { ok: true, result: { value: total, roman: r } };
  },
};
