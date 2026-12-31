// x402-pdf-text: plain text extraction from PDF URLs, keyless.
// Agents receive PDFs (invoices, reports, contracts) constantly
// and need the text without heavyweight parsers. Pure JS:
// inflates content streams with zlib and pulls text from
// BT/ET operators. Best for standard text PDFs; scanned
// image PDFs return a clear note. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-pdf-text-preview.

import { inflateSync } from "zlib";

function decodeStreams(s) {
  const out = [];
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    const end = s.indexOf("endstream", start);
    if (end < 0) break;
    const raw = s.slice(start, end).replace(/\r?\n$/, "");
    let chunk;
    try { chunk = inflateSync(Buffer.from(raw, "latin1")); } catch { re.lastIndex = end; continue; }
    const t = chunk.toString("latin1");
    if (t.includes("BT") || t.includes("Tj") || t.includes("TJ")) out.push(t);
    re.lastIndex = end;
  }
  return out;
}

function unescapePdf(str) {
  return str.replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", b: "", f: "\n", "(": "(", ")": ")", "\\": "\\" }[c]))
    .replace(/\\([0-7]{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
}

function extractText(content) {
  const parts = [];
  const re = /\((?:\\.|[^()\\])*\)/g;
  let m;
  while ((m = re.exec(content))) parts.push(unescapePdf(m[0].slice(1, -1)));
  const joined = parts.join("");
  const dec = new TextDecoder("windows-1252");
  const fixed = dec.decode(Buffer.from(joined, "latin1"));
  return fixed.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

import { guardedFetch } from "../ssrf-guard.mjs";

export const pdfTextTool = {
  slug: "x402-pdf-text",
  path: "/api/x402/x402-pdf-text",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno PDF Text",
  tags: ["pdf", "document", "text"],
  description:
    "Plain-text extraction from any PDF URL, keyless and dependency-free: inflates content streams and pulls text operators. Best for standard text PDFs; scanned image PDFs return an explanatory note. Send url=https://example.com/file.pdf&max_chars=5000. $0.002 USDC on Base. Preview at /api/x402/x402-pdf-text-preview.",
  params: {
    url: { description: "URL of the PDF file" },
    max_chars: { description: "cap returned text length (default 8000)" },
  },
  required: ["url"],
  exampleQuery: { url: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf" },
  outputSchema: { type: "object", properties: { text: { type: "string" }, "url": { "type": "string" }, "pages_est": { "type": "number" }, "note": { "type": "string" } }, required: ["text"] },
  outputExample: {
      "url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
      "pages_est": 1,
      "text": "",
      "note": "no_text_layer_likely_scanned"
    },
  validate(q) {
    let u = String(q?.url ?? "").trim();
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = "https://" + u;
    try { const p = new URL(u); if (p.protocol !== "https:" && p.protocol !== "http:") return { ok: false, error: "bad_url" }; return { ok: true, value: { url: u, max_chars: Math.min(Number(q?.max_chars) || 8000, 20000) } }; }
    catch { return { ok: false, error: "bad_url" }; }
  },
  async run(v) {
    try {
      const res = await guardedFetch(v.url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
      const ab = await res.arrayBuffer();
      const head = Buffer.from(ab.slice(0, 5)).toString("latin1");
      if (!head.startsWith("%PDF")) return { ok: false, status: 400, error: "not_pdf", body: { url: v.url, status: res.status } };
      const buf = Buffer.from(ab);
      const s = buf.toString("latin1");
      const streams = decodeStreams(s);
      const text = streams.map(extractText).join("\n\n");
      if (!text) return { ok: true, result: { url: v.url, pages_est: (s.match(/\/Type\s*\/Page[^s]/g) || []).length, text: "", note: "no_text_layer_likely_scanned" } };
      return { ok: true, result: { url: v.url, size_bytes: buf.length, pages_est: (s.match(/\/Type\s*\/Page[^s]/g) || []).length, chars: Math.min(text.length, v.max_chars), text: text.slice(0, v.max_chars) } };
    } catch (e) { return { ok: false, status: 502, error: "fetch_failed", body: { url: v.url }, details: String(e?.message).slice(0, 80) }; }
  },
};
