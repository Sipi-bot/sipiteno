// x402-text-wrap: hard-wrap, reflow and truncate text at a column width.
// Agents paste long lines into code comments, commit bodies, ASCII tables
// and chat cards, and the lines run off the screen. Send mode=wrap
// (default) to wrap at width=72 on word boundaries with an optional
// indent= on continuation lines; mode=unwrap to reflow hard-wrapped
// paragraphs back into single lines (blank line = paragraph break);
// mode=truncate to clip at width with "..." on a word boundary
// (ellipsize=false cuts hard). Deterministic, no external calls.
// Charged $0.002 USDC on Base. Preview at /api/x402/x402-text-wrap-preview.

function wrapText(text, width, indent) {
  const out = [];
  const ind = " ".repeat(indent || 0);
  for (const para of text.split(/\r?\n/)) {
    if (!para.trim()) { out.push(""); continue; }
    let line = "";
    const first = true;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!line.length) {
        line = (out.length === 0 || first) ? word : ind + word;
        // long single word harder than width
        while (line.length > width) { out.push(line.slice(0, width)); line = ind + line.slice(width); }
        continue;
      }
      if (line.length + 1 + word.length <= width) { line += " " + word; }
      else {
        out.push(line);
        let w = word;
        while ((ind + w).length > width) { out.push(ind + w.slice(0, width - ind.length)); w = w.slice(width - ind.length); }
        line = ind + w;
      }
    }
    if (line.length) out.push(line);
  }
  return out.join("\n");
}

function unwrapText(text) {
  return String(text).split(/\r?\n\s*\r?\n/).map((para) => para.replace(/\s*\r?\n\s*/g, " ").replace(/\s+/g, " ").trim()).join("\n\n");
}

function truncateText(text, width, wordSafe) {
  const s = String(text);
  if (s.length <= width) return s;
  let cut = width - 3;
  if (wordSafe && cut > 0) {
    const sp = s.lastIndexOf(" ", cut);
    if (sp > 0) cut = sp;
  }
  return s.slice(0, Math.max(0, cut)).trimEnd() + "...";
}

export const textWrapTool = {
  slug: "x402-text-wrap",
  path: "/api/x402/x402-text-wrap",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Text Wrap",
  tags: ["text", "formatting", "dev"],
  description:
    "Hard-wrap, reflow and truncate text at a column width. mode=wrap (default) wraps at width=72 on word boundaries with an optional indent on continuation lines; long words split at the column. mode=unwrap joins hard-wrapped paragraphs back into single lines (blank line = paragraph break). mode=truncate clips at width with an ellipsis on a word boundary, or hard-cut with ellipsize=false. Code comments, commit bodies and ASCII tables stay inside the box. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-text-wrap-preview.",
  params: {
    text: { description: "The text to transform", example: "long line of text..." },
    mode: { description: "wrap (default) | unwrap | truncate", example: "wrap" },
    width: { description: "Column width, default 72", example: "72" },
    indent: { description: "Spaces on continuation lines, default 0", example: "4" },
  },
  required: ["text"],
  exampleQuery: { text: "one very long line of text", width: "20" },
  outputSchema: {
    type: "object",
    properties: { result: { type: "string" }, original_length: { type: "number" }, result_length: { type: "number" } },
    required: ["result", "original_length", "result_length"],
  },
  outputExample: { result: "one very long line\\nof text", original_length: 24, result_length: 25 },
  validate(q) {
    const text = String(q?.text ?? "");
    const mode = String(q?.mode || "wrap").toLowerCase();
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 20000) return { ok: false, error: "too_long" };
    if (!["wrap", "unwrap", "truncate"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "wrap | unwrap | truncate" };
    let width = parseInt(q?.width, 10);
    if (isNaN(width)) width = 72;
    if (width < 8 || width > 500) return { ok: false, error: "invalid_width", hint: "8..500" };
    let indent = parseInt(q?.indent, 10);
    if (isNaN(indent) || indent < 0) indent = 0;
    if (indent >= width) return { ok: false, error: "invalid_indent", hint: "indent must be smaller than width" };
    return { ok: true, value: { text, mode, width, indent, ellipsize: String(q?.ellipsize ?? "true") !== "false" } };
  },
  async run(v) {
    let result;
    if (v.mode === "wrap") result = wrapText(v.text, v.width, v.indent);
    else if (v.mode === "unwrap") result = unwrapText(v.text);
    else result = truncateText(v.text, v.width, v.ellipsize);
    return { ok: true, result: { result, original_length: v.text.length, result_length: result.length, max_line: v.mode === "wrap" ? Math.max(...result.split("\n").map((l) => l.length)) : undefined } };
  },
};
