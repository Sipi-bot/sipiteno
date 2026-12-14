// x402-line-numbers: add line numbers to a text block, offline.
// Agents annotate code snippets and log excerpts for reports. Send
// text= and get every line prefixed with its number: start= sets the
// first number (default 1), sep= changes the separator (default "|"),
// pad=true zero-pads to the width of the last number, skip_blanks=
// true keeps blank lines unnumbered. Also returns total lines.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-line-numbers-preview.

export const lineNumbersTool = {
  slug: "x402-line-numbers",
  path: "/api/x402/x402-line-numbers",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Line Numbers",
  tags: ["text", "dev"],
  description:
    "Add line numbers to a text block, offline. Every line gets its number prefix: start= sets the first number (default 1), sep= changes the separator (default \"|\"), pad=true zero-pads to the width of the last number, skip_blanks=true keeps blank lines unnumbered. Returns the numbered text plus the total line count. For annotating code snippets and log excerpts in reports. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-line-numbers-preview.",
  params: {
    text: { description: "The text to number", example: "def hi():\n    print('hi')" },
    start: { description: "First line number, default 1", example: "1" },
    sep: { description: "Separator between number and line, default |", example: "| " },
    pad: { description: "true to zero-pad numbers", example: "false" },
  },
  required: ["text"],
  exampleQuery: { text: "def hi():\n    print('hi')" },
  outputSchema: { type: "object", properties: { text: { type: "string" }, lines: { type: "number" } }, required: ["text", "lines"] },
  outputExample: {
      "text": "1|def hi():\n2|    print('hi')",
      "lines": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 100000) return { ok: false, error: "too_long" };
    let start = parseInt(q?.start === undefined || q?.start === "" ? "1" : String(q.start), 10);
    if (isNaN(start)) return { ok: false, error: "invalid_start", hint: "integer" };
    let sep = q?.sep === undefined ? null : String(q.sep);
    if (sep !== null && sep.length > 8) return { ok: false, error: "invalid_sep", hint: "max 8 chars" };
    const pad = String(q?.pad || "").toLowerCase() === "true";
    const skipBlanks = String(q?.skip_blanks || "").toLowerCase() === "true";
    return { ok: true, value: { text, start, sep, pad, skipBlanks } };
  },
  async run(v) {
    const lines = v.text.split(/\r?\n/);
    const sep = v.sep === null ? "|" : v.sep;
    const width = String(v.start + lines.length - 1).length;
    const out = lines.map((l, i) => {
      const n = String(v.start + i);
      const label = v.pad ? n.padStart(width, "0") : n;
      return l.trim() === "" && v.skipBlanks ? l : `${label}${sep}${l}`;
    });
    return { ok: true, result: { text: out.join("\n"), lines: lines.length } };
  },
};
