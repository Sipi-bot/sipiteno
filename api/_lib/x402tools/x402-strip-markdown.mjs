// x402-strip-markdown: turn Markdown into plain text, offline.
// LLM output arrives wrapped in Markdown that downstream systems
// cannot display: **bold**, [links](url), code fences, tables.
// Send text= to get clean plain text back: formatting markers go,
// link labels survive, fenced code keeps its content without the
// backticks, tables keep the cell text separated by spaces, and
// headers/list bullets become ordinary lines. The Markdown itself
// is never parsed into HTML. Deterministic, no external calls.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-strip-markdown-preview.

export const stripMarkdownTool = {
  slug: "x402-strip-markdown",
  path: "/api/x402/x402-strip-markdown",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Strip Markdown",
  tags: ["text", "dev"],
  description:
    "Turn Markdown into plain text, offline. LLM output arrives wrapped in **bold**, [links](url), code fences and tables that downstream systems cannot display. text= strips the markers: link labels survive, fenced code keeps its content without the backticks, tables keep cell text space-separated, headers and list bullets become ordinary lines. The Markdown is never parsed to HTML, just cleaned. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-strip-markdown-preview.",
  params: {
    text: { description: "Markdown to strip", example: "# Title\n**bold** and [x](https://y.z)" },
  },
  required: [],
  exampleQuery: { text: "# Title\n**bold** and [x](https://y.z)" },
  outputSchema: { type: "object", properties: { plain: { type: "string" }, chars_before: { type: "number" }, chars_after: { type: "number" } }, required: ["plain", "chars_before", "chars_after"] },
  outputExample: {
      "plain": "Title\nbold and x",
      "chars_before": 37,
      "chars_after": 16
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const lines = v.text.split(/\r?\n/);
    const out = [];
    let inFence = false;
    for (const line of lines) {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) {
        out.push(line);
        continue;
      }
      let s = line;
      s = s.replace(/^#{1,6}\s+/, "");
      s = s.replace(/^\s*>\s?/, "");
      s = s.replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/, "");
      s = s.replace(/^\s*\d+[.)]\s+/, "");
      if (/^\s*\|.*\|\s*$/.test(s)) {
        const cells = s.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
        if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
        s = cells.join(" ");
      }
      s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
      s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
      s = s.replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1");
      s = s.replace(/`([^`]*)`/g, "$1");
      s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
      s = s.replace(/__([^_]+)__/g, "$1");
      s = s.replace(/(^|\W)\*([^*]+)\*(?=\W|$)/g, "$1$2");
      s = s.replace(/(^|\W)_([^_]+)_(?=\W|$)/g, "$1$2");
      s = s.replace(/~~([^~]+)~~/g, "$1");
      s = s.replace(/\r?\n?<[^>]+>/g, "");
      if (s.trim()) out.push(s.trim());
    }
    const plain = out.join("\n");
    return { ok: true, result: { plain, chars_before: v.text.length, chars_after: plain.length } };
  },
};
