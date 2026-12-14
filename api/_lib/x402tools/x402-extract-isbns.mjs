// x402-extract-isbns: pull ISBN-10 and ISBN-13 codes out of text,
// offline. Bookstore listings, library exports and metadata sheets
// carry ISBNs like 978-3-16-148410-0 or 0-306-40615-2. Send text=
// to get each valid ISBN found, deduplicated, with first-seen
// position, its raw form, the normalized digits and whether it is
// ISBN-10 or ISBN-13. Every candidate must pass the real checksum
// (mod-10 for 13, mod-11 for 10), so serial numbers, phone
// fragments and made-up codes stay out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-isbns-preview.

export const extractIsbnsTool = {
  slug: "x402-extract-isbns",
  path: "/api/x402/x402-extract-isbns",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract ISBNs",
  tags: ["text", "data"],
  description:
    "Pull ISBN-10 and ISBN-13 codes out of text, offline. Bookstore listings, library exports and metadata sheets carry ISBNs like 978-3-16-148410-0 or 0-306-40615-2. text= returns each valid ISBN found, deduplicated, with first-seen position, its raw form, normalized digits and ISBN-10 vs ISBN-13. Every candidate must pass the real checksum (mod-10 for 13, mod-11 for 10), so made-up codes stay out. $0.002 USDC on Base. Preview at /api/x402/x402-extract-isbns-preview.",
  params: {
    text: { description: "Text to scan", example: "isbn 978-3-16-148410-0, also 0-306-40615-2" },
  },
  required: [],
  exampleQuery: { text: "isbn 978-3-16-148410-0" },
  outputSchema: { type: "object", properties: { isbns: { type: "array" }, count: { type: "number" } }, required: ["isbns", "count"] },
  outputExample: {
      "isbns": [
        {
          "raw": "978-3-16-148410-0",
          "normalized": "9783161484100",
          "kind": "ISBN-13",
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
    const valid13 = (d) => {
      if (!/^97[89]\d{10}$/.test(d)) return false;
      let sum = 0;
      for (let i = 0; i < 13; i++) sum += parseInt(d[i], 10) * (i % 2 === 0 ? 1 : 3);
      return sum % 10 === 0;
    };
    const valid10 = (d) => {
      if (!/^\d{9}[\dX]$/.test(d)) return false;
      let sum = 0;
      for (let i = 0; i < 10; i++) {
        const c = d[i] === "X" ? 10 : parseInt(d[i], 10);
        sum += c * (10 - i);
      }
      return sum % 11 === 0;
    };
    const seen = new Map();
    const push = (raw, normalized, kind, at) => {
      const key = normalized;
      if (seen.has(key)) return;
      seen.set(key, { raw, normalized, kind, first_at: at });
    };
    for (const m of v.text.matchAll(/\b(?:97[89][\s-]?)?(?:\d[\s-]?){8,11}[\dXx]\b/g)) {
      const raw = m[0].trim();
      const digits = raw.replace(/[\s-]/g, "").toUpperCase();
      const at = m.index;
      if (digits.length === 13 && valid13(digits)) push(raw, digits, "ISBN-13", at);
      else if (digits.length === 10 && valid10(digits)) push(raw, digits, "ISBN-10", at);
    }
    const isbns = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { isbns, count: isbns.length } };
  },
};
