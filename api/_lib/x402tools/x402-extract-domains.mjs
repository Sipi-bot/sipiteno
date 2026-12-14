// x402-extract-domains: pull domain names out of text, offline.
// Agents scan scraped pages, letters and notes that mention sites in
// prose, inside URLs or after an @ in email addresses. Send text= to
// get a deduplicated, lowercased list of every domain found, with the
// scheme, www prefix and trailing punctuation stripped. Common file
// names like report.pdf or logo.png are skipped via an extension list,
// and version-number lookalikes do not match. Deterministic, no
// external calls, nothing resolved over DNS. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-extract-domains-preview.

const DOMAIN = /\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}\b/gi;
const EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "pdf", "doc", "docx", "xls", "xlsx", "csv", "zip", "tar", "gz", "mp3", "mp4", "mov", "avi", "json", "xml", "yaml", "yml", "toml", "ini", "env", "md", "txt", "html", "css", "js", "ts", "py", "rb", "go", "rs", "java", "php", "sh", "exe", "dmg", "pkg", "iso", "woff", "woff2", "ttf", "eot", "ico"]);
const NUMS = /^[\d.]+$/;

export const extractDomainsTool = {
  slug: "x402-extract-domains",
  path: "/api/x402/x402-extract-domains",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Domains",
  tags: ["text", "dev"],
  description:
    "Pull domain names out of text, offline. text= returns a deduplicated lowercased list of every domain found in prose, inside URLs or after the @ of an email address, with scheme, www prefix and trailing punctuation stripped. File names like report.pdf or logo.png are skipped via an extension list. Nothing is resolved over DNS. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-extract-domains-preview.",
  params: {
    text: { description: "Text to scan", example: "See https://www.sipiteno.com/docs or email ops@acme.io." },
  },
  required: [],
  exampleQuery: { text: "See https://www.sipiteno.com/docs or email ops@acme.io. Report at sipiteno.com" },
  outputSchema: { type: "object", properties: { domains: { type: "array" }, unique: { type: "number" }, "total": { "type": "number" } }, required: ["domains", "unique"] },
  outputExample: {
      "domains": [
        "sipiteno.com",
        "acme.io"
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
    const raw = v.text.match(DOMAIN) || [];
    const out = [];
    const seen = new Set();
    let total = 0;
    for (let m of raw) {
      m = m.toLowerCase().replace(/[.,;:!?)\]}'"]+$/, "").replace(/^www\./, "");
      const tld = m.split(".").pop();
      if (EXT.has(tld)) continue;
      if (NUMS.test(m)) continue;
      if (/^[0-9-]+$/.test(m.split(".")[0]) && m.split(".").length === 2 && /^\d+$/.test(tld.slice(0, 2))) continue;
      total++;
      if (!seen.has(m)) { seen.add(m); out.push(m); }
    }
    return { ok: true, result: { domains: out, total, unique: out.length } };
  },
};
