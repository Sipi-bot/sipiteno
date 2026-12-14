// x402-normalize-whitespace: clean messy spacing in text, offline.
// Pasted documents and scraped pages carry double spaces, tabs
// mixed with spaces and stray trailing blanks that break matching
// and layout. Send text= to collapse runs of spaces and tabs to a
// single space, drop trailing blanks at line ends and normalize
// Windows line endings to LF. keep_newlines=0 flattens everything
// to one line instead. Nothing is reformatted against a style
// guide. Deterministic, no external calls. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-normalize-whitespace-preview.

export const normalizeWhitespaceTool = {
  slug: "x402-normalize-whitespace",
  path: "/api/x402/x402-normalize-whitespace",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Normalize Whitespace",
  tags: ["text", "dev"],
  description:
    "Clean messy spacing in text, offline. text= collapses runs of spaces and tabs to one space, strips trailing blanks at every line end and turns Windows CRLF endings into LF, so pasted or scraped documents stop breaking matches. keep_newlines=0 flattens the whole text to one line instead. The character count before and after is returned so the shrink is visible. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-normalize-whitespace-preview.",
  params: {
    text: { description: "Text to clean", example: "hello   world \r\n next  line" },
    keep_newlines: { description: "0 flattens to a single line", example: "0" },
  },
  required: [],
  exampleQuery: { text: "hello   world \r\n next  line" },
  outputSchema: { type: "object", properties: { result: { type: "string" }, chars_before: { type: "number" }, chars_after: { type: "number" } }, required: ["result", "chars_before", "chars_after"] },
  outputExample: {
      "result": "hello world\nnext line",
      "chars_before": 27,
      "chars_after": 21
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    const kn = q?.keep_newlines;
    if (kn !== undefined && !["0", "1"].includes(String(kn).trim())) return { ok: false, error: "invalid_keep_newlines", hint: "0 or 1" };
    return { ok: true, value: { text, keep: String(kn ?? "1").trim() !== "0" } };
  },
  async run(v) {
    let out = v.text.replace(/\r\n?/g, "\n");
    if (!v.keep) {
      out = out.replace(/\s+/g, " ").trim();
    } else {
      out = out.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    }
    return { ok: true, result: { result: out, chars_before: v.text.length, chars_after: out.length } };
  },
};
