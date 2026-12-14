// x402-html-escape: make text safe to embed, or strip HTML down to text.
// Two jobs agents do all day: escape user text before dropping it into an
// HTML email/page template (XSS-safe), and strip HTML tags to get plain
// text from a fetched snippet. Send the text and mode=escape (default) or
// mode=strip. Escaping covers & < > " ' ; stripping removes tags, decodes
// the common entities and collapses whitespace. Deterministic, no external
// calls. Charged $0.002 USDC on Base. Preview at /api/x402/x402-html-escape-preview.

const decodeEntities = (s) =>
  s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#0?39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

export const htmlEscapeTool = {
  slug: "x402-html-escape",
  path: "/api/x402/x402-html-escape",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 HTML Escape",
  tags: ["text", "html", "security", "formatting"],
  description:
    "Make text safe to embed or strip HTML down to plain text. mode=escape (default): escape & < > quotes so user text can drop into an HTML template without breaking markup or creating XSS. mode=strip: remove tags, decode common entities, collapse whitespace. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-html-escape-preview.",
  params: {
    text: { description: "Input text or HTML snippet (url-encoded)", example: "%3Cscript%3Ex%3C%2Fscript%3Ehello" },
    mode: { description: "escape (default) or strip", example: "escape" },
  },
  required: ["text"],
  exampleQuery: { text: "%3Cscript%3Ex%3C%2Fscript%3Ehello", mode: "escape" },
  outputSchema: {
    type: "object",
    properties: { result: { type: "string" }, mode: { type: "string" }, "chars": { "type": "number" } },
    required: ["result", "mode"],
  },
  outputExample: {
      "result": "%3Cscript%3Ex%3C%2Fscript%3Ehello",
      "mode": "escape",
      "chars": 33
    },
  validate(q) {
    const text = String(q?.text || "").trim();
    const mode = String(q?.mode || "escape").toLowerCase();
    if (!text) return { ok: false, error: "missing_text" };
    if (text.length > 20000) return { ok: false, error: "too_long", hint: "up to 20000 chars" };
    if (!["escape", "strip"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "escape or strip" };
    return { ok: true, value: { text, mode } };
  },
  async run(v) {
    let result;
    if (v.mode === "escape") {
      result = v.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    } else {
      result = decodeEntities(v.text.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    }
    return { ok: true, result: { result, mode: v.mode, chars: result.length } };
  },
};
