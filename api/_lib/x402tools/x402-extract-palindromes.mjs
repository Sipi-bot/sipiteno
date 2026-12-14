// x402-extract-palindromes: find words that read the same both
// ways, offline. Puzzle apps, copy checks and word games need
// palindromes like level, radar, noon. Send text= to get each
// palindrome found, deduplicated case-insensitively, with first
// seen position, the original casing and its length. Only words
// of 3+ letters count, so single letters and two-letter echoes
// stay out. Optional min_length= to raise the bar. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-palindromes-preview.

export const extractPalindromesTool = {
  slug: "x402-extract-palindromes",
  path: "/api/x402/x402-extract-palindromes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Palindromes",
  tags: ["text", "social"],
  description:
    "Find words that read the same both ways, offline. Puzzle apps, copy checks and word games need palindromes like level, radar or noon. text= returns each palindrome found, deduplicated case-insensitively, with first-seen position, the original casing and its length. Only words of 3 or more letters count, so single letters and two-letter echoes stay out. Optional min_length raises the bar. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-palindromes-preview.",
  params: {
    text: { description: "Text to scan", example: "Level up at noon with the radar on" },
    min_length: { description: "Minimum word length, default 3", example: "4" },
  },
  required: [],
  exampleQuery: { text: "Level up at noon with the radar on" },
  outputSchema: { type: "object", properties: { palindromes: { type: "array" }, count: { type: "number" } }, required: ["palindromes", "count"] },
  outputExample: {
      "palindromes": [
        {
          "word": "Level",
          "length": 5,
          "first_at": 0
        },
        {
          "word": "noon",
          "length": 4,
          "first_at": 12
        },
        {
          "word": "radar",
          "length": 5,
          "first_at": 26
        }
      ],
      "count": 3
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    let min = parseInt(String(q?.min_length ?? "3"), 10);
    if (Number.isNaN(min) || min < 3) min = 3;
    if (min > 50) return { ok: false, error: "min_length_too_big" };
    return { ok: true, value: { text, min } };
  },
  async run(v) {
    const seen = new Map();
    for (const m of v.text.matchAll(/[A-Za-z][A-Za-z']*[A-Za-z]|[A-Za-z]/g)) {
      const w = m[0];
      if (w.length < v.min) continue;
      const low = w.toLowerCase();
      if (low !== [...low].reverse().join("")) continue;
      if (seen.has(low)) continue;
      seen.set(low, { word: w, length: w.length, first_at: m.index });
    }
    const palindromes = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { palindromes, count: palindromes.length } };
  },
};
