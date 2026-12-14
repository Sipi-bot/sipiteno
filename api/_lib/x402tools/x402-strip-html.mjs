// x402-strip-html: HTML to plain text, offline.
// Agents ingest scraped pages and get markup soup. Send html= and get
// readable text: script/style/noscript contents dropped, block tags
// become line breaks, inline tags vanish, common named and numeric
// entities decoded (from &amp; and &copy; to &#39; and &#x27;), keeps
// line structure with keep_lines=true (default) or collapses to one
// space with keep_lines=false. Returns text, tags removed count and
// word count. Deterministic, no external calls. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-strip-html-preview.

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "\u00a9", reg: "\u00ae", trade: "\u2122", hellip: "\u2026", mdash: "\u2014", ndash: "\u2013", lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201c", rdquo: "\u201d", bull: "\u2022", middot: "\u00b7", deg: "\u00b0", euro: "\u20ac", pound: "\u00a3", yen: "\u00a5", cent: "\u00a2", sect: "\u00a7", para: "\u00b6", times: "\u00d7", divide: "\u00f7", minus: "\u2212", plusmn: "\u00b1", frac12: "\u00bd", frac14: "\u00bc", frac34: "\u00be", sup2: "\u00b2", sup3: "\u00b3", laquo: "\u00ab", raquo: "\u00bb", shyp: "" };

const BLOCK = new Set(["address", "article", "aside", "blockquote", "br", "caption", "dd", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p", "pre", "section", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul"]);

export const stripHtmlTool = {
  slug: "x402-strip-html",
  path: "/api/x402/x402-strip-html",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Strip HTML",
  tags: ["text", "scrape", "dev"],
  description:
    "HTML to plain text, offline. script/style/noscript contents dropped, block tags become line breaks, inline tags vanish, common named and numeric entities decoded (from &amp; to &#39;). keep_lines=true (default) preserves line structure; keep_lines=false collapses to single spaces. Returns the text, tags-removed count and word count. For cleaning scraped pages before LLM input. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-strip-html-preview.",
  params: {
    html: { description: "The HTML to convert to plain text", example: "<p>Hello &amp; welcome</p>" },
    keep_lines: { description: "false to collapse all whitespace to single spaces (default true)", example: "true" },
  },
  required: ["html"],
  exampleQuery: { html: "<h1>Title</h1><p>Hello &amp; welcome.</p><script>bad()</script>" },
  outputSchema: { type: "object", properties: { text: { type: "string" }, tags_removed: { type: "number" }, words: { type: "number" } }, required: ["text", "tags_removed", "words"] },
  outputExample: {
      "text": "Title\n\nHello & welcome.",
      "tags_removed": 5,
      "words": 4
    },
  validate(q) {
    const html = String(q?.html ?? "");
    if (!html.trim()) return { ok: false, error: "missing_html" };
    if (html.length > 100000) return { ok: false, error: "too_long" };
    const keepLines = String(q?.keep_lines || "").toLowerCase() !== "false";
    return { ok: true, value: { html, keepLines } };
  },
  async run(v) {
    let out = "";
    let tags = 0;
    let i = 0;
    const dropRe = /^<\s*(script|style|noscript)\b/i;
    while (i < v.html.length) {
      const lt = v.html.indexOf("<", i);
      if (lt === -1) { out += v.html.slice(i); break; }
      out += v.html.slice(i, lt);
      if (dropRe.test(v.html.slice(lt))) {
        const closeIdx = v.html.toLowerCase().indexOf("</" + v.html.slice(lt + 1).match(/^([a-z0-9]+)/i)[1], lt);
        if (closeIdx === -1) break;
        i = v.html.indexOf(">", closeIdx);
        i = i === -1 ? v.html.length : i + 1;
        tags++;
        continue;
      }
      const gt = v.html.indexOf(">", lt);
      if (gt === -1) { out += v.html.slice(lt); break; }
      const tag = v.html.slice(lt + 1, gt);
      tags++;
      const name = tag.replace(/^\/|[^a-z0-9].*$/gi, "").toLowerCase();
      if (BLOCK.has(name)) out += "\n";
      i = gt + 1;
    }
    out = out.replace(/&([a-z]+|#[0-9]+|#x[0-9a-f]+);/gi, (m, e) => {
      const lower = e.toLowerCase();
      if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16) || 0xfffd);
      if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10) || 0xfffd);
      return ENT[lower] !== undefined ? ENT[lower] : m;
    });
    if (!v.keepLines) out = out.replace(/\s+/g, " ");
    else out = out.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
    const text = out.trim();
    return { ok: true, result: { text, tags_removed: tags, words: text ? text.split(/\s+/).length : 0 } };
  },
};
