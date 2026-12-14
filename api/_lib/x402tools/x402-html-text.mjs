// x402-html-text: extract clean text from HTML, offline.
// Agents scraping pages need plain text without tags, scripts and
// styles. Regex + entity decode, block tags become line breaks.
// Pure JS, no upstream, never rate-limited. Send html=...
// URL-encoded (max 30000 chars). Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-html-text-preview.

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "-", ndash: "-", hellip: "...", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', copy: "(c)", reg: "(R)", trade: "(TM)", deg: "deg", middot: "-" };

function decode(s) {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_, e) => {
    if (e[0] === "#") {
      try {
        const num = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return num > 0 && num < 0x110000 ? String.fromCodePoint(num) : "";
      } catch { return ""; }
    }
    return ENT[e.toLowerCase()] ?? "";
  });
}

export const htmlTextTool = {
  slug: "x402-html-text",
  path: "/api/x402/x402-html-text",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno HTML2Text",
  tags: ["html", "text", "scraping"],
  description:
    "Extract clean plain text from HTML, fully offline: strips tags, scripts and styles, decodes entities, keeps line breaks for blocks, returns title and word count. Send html=... URL-encoded (max 30000 chars). $0.002 USDC on Base. Preview at /api/x402/x402-html-text-preview.",
  params: { html: { description: "HTML string (URL-encoded)" } },
  required: ["html"],
  exampleQuery: { html: '<h1>Hi</h1><p>Hello <b>world</b>.</p>' },
  outputSchema: { type: "object", properties: { text: { type: "string" }, words: { type: "number" }, "title": { "type": ["string", "null"] }, "chars": { "type": "number" } }, required: ["text", "words"] },
  outputExample: {
      "title": null,
      "text": "Hi\nHello world .",
      "words": 4,
      "chars": 16
    },
  validate(q) {
    const html = String(q?.html ?? "");
    if (!html.trim()) return { ok: false, error: "html_required" };
    if (html.length > 30000) return { ok: false, error: "html_too_long_max_30000" };
    return { ok: true, value: { html } };
  },
  async run(v) {
    let h = v.html;
    const titleM = h.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    h = h.replace(/<(script|style|noscript|svg|template)[^>]*>[\s\S]*?<\/\1>/gi, " ")
         .replace(/<!--[\s\S]*?-->/g, " ")
         .replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|br)>/gi, "\n")
         .replace(/<br\s*\/?>/gi, "\n")
         .replace(/<[^>]+>/g, " ");
    const text = decode(h).replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    const words = text.split(/\s+/).filter(Boolean).length;
    return { ok: true, result: {
      title: titleM ? decode(titleM[1]).trim() : null,
      text, words,
      chars: text.length,
    } };
  },
};
