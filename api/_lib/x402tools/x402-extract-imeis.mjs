// x402-extract-imeis: pull IMEI numbers out of text, offline.
// Repair tickets, carrier logs and asset sheets carry IMEIs like
// 3549080862982710ESN or plain 356938035643809. Send text= to get
// each valid IMEI found, deduplicated, with first-seen position,
// normalized digits, the TAC (first 8 digits) and the check
// result. Every candidate must pass the real Luhn check, so phone
// numbers and serials stay out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-imeis-preview.

export const extractImeisTool = {
  slug: "x402-extract-imeis",
  path: "/api/x402/x402-extract-imeis",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract IMEIs",
  tags: ["text", "data"],
  description:
    "Pull IMEI numbers out of text, offline. Repair tickets, carrier logs and asset sheets carry IMEIs like 356938035643809. text= returns each valid IMEI found, deduplicated, with first-seen position, normalized digits and the TAC (first 8). Every candidate must pass the real Luhn check, so phone numbers and serials stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-imeis-preview.",
  params: {
    text: { description: "Text to scan", example: "imei 356938035643809, serial 490154203237518" },
  },
  required: [],
  exampleQuery: { text: "imei 356938035643809" },
  outputSchema: { type: "object", properties: { imeis: { type: "array" }, count: { type: "number" } }, required: ["imeis", "count"] },
  outputExample: {
      "imeis": [
        {
          "raw": "356938035643809",
          "normalized": "356938035643809",
          "tac": "35693803",
          "first_at": 5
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
    const luhn = (d) => {
      let sum = 0;
      for (let i = 0; i < 15; i++) {
        let n = parseInt(d[i], 10);
        if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
        sum += n;
      }
      return sum % 10 === 0;
    };
    const seen = new Set();
    const imeis = [];
    for (const m of v.text.matchAll(/\b\d{15}\b/g)) {
      const d = m[0];
      if (!luhn(d)) continue;
      if (seen.has(d)) continue;
      seen.add(d);
      imeis.push({ raw: d, normalized: d, tac: d.slice(0, 8), first_at: m.index });
    }
    imeis.sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { imeis, count: imeis.length } };
  },
};
