// x402-extract-phones: pull phone numbers out of text, offline.
// Agents process scraped pages, letters and contact dumps that hide
// phone numbers in prose. Send text= to get a deduplicated list of the
// numbers found, kept as written, digits-only and E.164-ish normalized.
// Optional cc= (like 44 for UK) is assumed for bare 10-digit national
// numbers, so they normalize to a callable form. Handles +, dashes,
// dots, spaces and parentheses. Nothing is dialed or verified against
// a live network. Deterministic, no external calls.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-phones-preview.

const PHONE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])?\d{2,4}(?:[\s.-]?\d{2,4}){1,4}/g;

export const extractPhonesTool = {
  slug: "x402-extract-phones",
  path: "/api/x402/x402-extract-phones",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Phones",
  tags: ["text", "dev"],
  description:
    "Pull phone numbers out of text, offline. text= returns a deduplicated list of numbers found, each as written, digits-only and normalized. Optional cc= like 44 for the UK is assumed for bare 10-digit national numbers. Handles plus prefixes, dashes, dots, spaces and parentheses; bare digit runs with no separators are treated as IDs and skipped. Deterministic, no external calls, nothing dialed. $0.002 USDC on Base. Preview at /api/x402/x402-extract-phones-preview.",
  params: {
    text: { description: "Text to scan", example: "Call +1 (555) 123-4567 or 020 7946 0958." },
    cc: { description: "Country code assumed for bare national numbers", example: "44" },
  },
  required: [],
  exampleQuery: { text: "Call +1 (555) 123-4567 or 020 7946 0958." },
  outputSchema: { type: "object", properties: { phones: { type: "array" }, unique: { type: "number" }, "total": { "type": "number" } }, required: ["phones", "unique"] },
  outputExample: {
      "phones": [
        {
          "raw": "+1 (555) 123-4567",
          "digits": "15551234567",
          "normalized": "+15551234567",
          "assumed_cc": null
        },
        {
          "raw": "020 7946 0958",
          "digits": "02079460958",
          "normalized": "+02079460958",
          "assumed_cc": null
        }
      ],
      "total": 2,
      "unique": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    let cc = null;
    if (q?.cc !== undefined && String(q.cc).trim() !== "") {
      cc = String(q.cc).trim();
      if (!/^\d{1,3}$/.test(cc)) return { ok: false, error: "invalid_cc", hint: "digits only, e.g. 44" };
    }
    return { ok: true, value: { text, cc } };
  },
  async run(v) {
    const raw = v.text.match(PHONE) || [];
    const out = [];
    const seen = new Set();
    let total = 0;
    for (let m of raw) {
      m = m.trim();
      const digits = m.replace(/\D/g, "");
      if (digits.length < 7 || digits.length > 15) continue;
      if (!/[+\s().-]/.test(m)) continue; // bare digit runs are IDs or prices, not numbers
      if (/^(19|20)\d{2}/.test(digits) && digits.length === 4) continue;
      total++;
      const key = digits;
      if (seen.has(key)) continue;
      seen.add(key);
      let normalized;
      if (m.startsWith("+")) normalized = "+" + digits;
      else if (digits.length === 10 && v.cc) normalized = "+" + v.cc + digits;
      else if (digits.length > 10) normalized = "+" + digits;
      else normalized = digits;
      out.push({ raw: m, digits, normalized, assumed_cc: !m.startsWith("+") && digits.length === 10 && !!v.cc ? v.cc : null });
    }
    return { ok: true, result: { phones: out, total, unique: out.length } };
  },
};
