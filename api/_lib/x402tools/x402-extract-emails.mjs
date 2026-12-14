// x402-extract-emails: pull email addresses out of text, offline.
// Agents process web pages, PDFs, letters and scraped HTML that contain
// contact emails buried in prose. Send text= to get a deduplicated list
// of the addresses it contains, with total and unique counts. The match
// ignores punctuation trails, lowercases for dedupe and skips md5-like
// hex strings and file names. Deterministic, no external calls.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-emails-preview.

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const HEXLIKE = /^[0-9a-f]{16,}$/i;

export const extractEmailsTool = {
  slug: "x402-extract-emails",
  path: "/api/x402/x402-extract-emails",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Emails",
  tags: ["text", "dev"],
  description:
    "Pull email addresses out of text, offline. text= returns a deduplicated list of every address it contains with total and unique counts. Trailing punctuation like a comma or period is dropped, matches are lowercased for dedupe, md5-like hex strings and bare file names are skipped. Useful on scraped pages, letter bodies and PDF text before outreach. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-extract-emails-preview.",
  params: {
    text: { description: "Text to scan", example: "Contact sales@sipiteno.com or ops@acme.io." },
  },
  required: [],
  exampleQuery: { text: "Contact sales@sipiteno.com or Sales@Sipiteno.com, ops@acme.io." },
  outputSchema: { type: "object", properties: { emails: { type: "array" }, unique: { type: "number" }, "total": { "type": "number" } }, required: ["emails", "unique"] },
  outputExample: {
      "emails": [
        "sales@sipiteno.com",
        "ops@acme.io"
      ],
      "total": 3,
      "unique": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const raw = v.text.match(EMAIL) || [];
    const emails = [];
    const seen = new Set();
    let total = 0;
    for (let m of raw) {
      m = m.replace(/[.,;:!?)\]}'"]+$/, "");
      if (!m.includes("@") || HEXLIKE.test(m.split("@")[0])) continue;
      total++;
      const key = m.toLowerCase();
      if (!seen.has(key)) { seen.add(key); emails.push(key); }
    }
    return { ok: true, result: { emails, total, unique: emails.length } };
  },
};
