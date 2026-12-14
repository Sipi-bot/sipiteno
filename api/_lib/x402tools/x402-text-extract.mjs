// x402-text-extract: strip HTML or Markdown to clean plain text, offline.
// Agents scrape a page or a chat export and then feed the raw markup to
// a model, paying token tax for tags and syntax they never needed.
// mode=html (default) drops tags, decodes the common entities, turns
// block tags (p, br, li, h1-6, div) into line breaks and collapses
// whitespace. mode=markdown strips md syntax: headers, bold/italic
// markers, code fences, images, links [text](url) -> text. Script and
// style contents are dropped, not dumped. Deterministic, no external
// calls. Charged $0.002 USDC on Base. Preview at /api/x402/x402-text-extract-preview.

const BLOCKS = /^(p|br|div|li|tr|h[1-6]|section|article|header|footer|blockquote|ul|ol|table)$/;

function htmlToText(html) {
  let s = String(html);
  s = s.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(script|style)[^>]*\/>/gi, "");
  s = s.replace(/<\/?[a-z][^>]*>/gi, (tag) => {
    const name = (tag.match(/^<\/?\s*([a-z][a-z0-9]*)/i) || [])[1]?.toLowerCase() || "";
    if (!BLOCKS.test(name)) return "";
    return tag[1] === "/" ? "" : "\n";
  });
  s = s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d));
  s = s.split(/\n/).map((l) => l.replace(/\s+/g, " ").trim()).join("\n");
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

function mdToText(md) {
  let s = String(md);
  s = s.replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*\n?/g, "").trim());
  s = s.replace(/`([^`]+)`/g, "$1");
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1");
  s = s.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  s = s.replace(/^\s{0,3}>\s?/gm, "");
  s = s.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "");
  s = s.replace(/^\s*([-*+]|\d+\.)\s+/gm, "");
  s = s.replace(/(\*\*\*|\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2");
  s = s.replace(/(\*|_)(?=\S)([^*_]+?)(?<=\S)\1/g, "$2");
  s = s.replace(/^\s*([-*_]\s*){3,}$/gm, "");
  s = s.replace(/\|/g, " ").replace(/ {2,}/g, " ");
  s = s.split(/\n/).map((l) => l.trim()).join("\n");
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

export const textExtractTool = {
  slug: "x402-text-extract",
  path: "/api/x402/x402-text-extract",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Text Extract",
  tags: ["text", "html", "markdown", "dev"],
  description:
    "Strip HTML or Markdown to clean plain text, offline. mode=html (default) drops tags, decodes common entities, turns block tags into line breaks, removes script and style contents and collapses whitespace. mode=markdown strips headers, bold and italic markers, code fences, images, and links to their text. Stops the token tax of feeding raw markup to a model. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-text-extract-preview.",
  params: {
    input: { description: "HTML or Markdown source", example: "<p>Hello <b>world</b></p>" },
    mode: { description: "html (default) or markdown", example: "html" },
  },
  required: ["input"],
  exampleQuery: { input: "%3Cp%3EHello%20%3Cb%3Eworld%3C%2Fb%3E%3C%2Fp%3E" },
  outputSchema: {
    type: "object",
    properties: { text: { type: "string" }, original_length: { type: "number" }, text_length: { type: "number" } },
    required: ["text", "original_length", "text_length"],
  },
  outputExample: {
      "text": "%3Cp%3EHello%20%3Cb%3Eworld%3C%2Fb%3E%3C%2Fp%3E",
      "original_length": 47,
      "text_length": 47
    },
  validate(q) {
    const input = String(q?.input ?? "");
    const mode = String(q?.mode || "html").toLowerCase();
    if (!input.trim()) return { ok: false, error: "missing_input" };
    if (input.length > 30000) return { ok: false, error: "too_long" };
    if (!["html", "markdown"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "html or markdown" };
    return { ok: true, value: { input, mode } };
  },
  async run(v) {
    const text = v.mode === "html" ? htmlToText(v.input) : mdToText(v.input);
    return { ok: true, result: { text, original_length: v.input.length, text_length: text.length } };
  },
};
