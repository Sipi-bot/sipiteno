// x402-extract-ratios: pull ratio expressions out of text,
// offline. Design specs, video briefs and engineering docs carry
// ratios like 16:9, 4:3, 1.85:1 or 16 by 9. Send text= to get
// each ratio found, deduplicated, with first-seen position, the
// raw form, the simplified whole-number form (via greatest common
// divisor) and the decimal value. Requires a colon, "by" or an
// explicit "ratio" context word, so times like 16:45 stay out.
// No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-ratios-preview.

export const extractRatiosTool = {
  slug: "x402-extract-ratios",
  path: "/api/x402/x402-extract-ratios",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Ratios",
  tags: ["text", "data"],
  description:
    "Pull ratio expressions out of text, offline. Design specs, video briefs and engineering docs carry ratios like 16:9, 4:3, 1.85:1 or 16 by 9. text= returns each ratio found, deduplicated, with first-seen position, the raw form, the simplified whole-number form and the decimal value. Requires a colon, by or a ratio context word, so clock times like 16:45 stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-ratios-preview.",
  params: {
    text: { description: "Text to scan", example: "aspect ratio 16:9, print 4 by 3, cinema 1.85:1, meet at 16:45" },
  },
  required: [],
  exampleQuery: { text: "aspect ratio 16:9" },
  outputSchema: { type: "object", properties: { ratios: { type: "array" }, count: { type: "number" } }, required: ["ratios", "count"] },
  outputExample: {
      "ratios": [
        {
          "raw": "16:9",
          "simplified": "16:9",
          "decimal": 1.78,
          "first_at": 13
        }
      ],
      "count": 1
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    const seen = new Set();
    const ratios = [];
    const push = (raw, a, b, at) => {
      if (a <= 0 || b <= 0) return;
      const dec = Math.round((a / b) * 100) / 100;
      const key = raw.toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key)) return;
      seen.add(key);
      const g = gcd(Math.round(a), Math.round(b));
      const simplified = Number.isInteger(a) && Number.isInteger(b) ? `${a / g}:${b / g}` : raw.replace(/\s+/g, "");
      ratios.push({ raw, simplified, decimal: dec, first_at: at });
    };
    for (const m of v.text.matchAll(/\b(\d+(?:\.\d+)?)\s?:\s?(\d+(?:\.\d+)?)\s?(?:ratio|aspect)?/gi)) {
      const raw = m[0].trim();
      const at = m.index;
      // clock-time guard: reject HH:MM where both parts are small
      // integers and the next char is not a ratio hint
      const h = parseInt(m[1], 10), mm = parseInt(m[2], 10);
      const isClock = Number.isInteger(h) && Number.isInteger(mm) && h >= 0 && h <= 23 && mm <= 59 && !/ratio|aspect/i.test(raw) && !/ratio|aspect|resolution|proportion/i.test(v.text.slice(Math.max(0, at - 40), at + 10));
      if (isClock) continue;
      push(raw, parseFloat(m[1]), parseFloat(m[2]), at);
    }
    for (const m of v.text.matchAll(/\b(\d{1,4})\s+by\s+(\d{1,4})\b(?=\s*(?:ratio|aspect)?)/gi)) {
      const ctx = v.text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 20);
      if (!/ratio|aspect|resolution|proportion/i.test(ctx)) continue;
      push(m[0].trim(), parseInt(m[1], 10), parseInt(m[2], 10), m.index);
    }
    ratios.sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { ratios, count: ratios.length } };
  },
};
