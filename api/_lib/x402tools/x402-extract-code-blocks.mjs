// x402-extract-code-blocks: pull fenced code blocks out of markdown text, offline.
// Docs, READMEs and agent transcripts carry fenced blocks like
// ```python
// print("hi")
// ``` plus inline `code` spans. Send text= to get each fenced
// block found, deduplicated, with first-seen position, the
// language tag if one was written, the code as-is and its line
// count. Unclosed fences are skipped, so half-pasted snippets
// stay out. Inline backtick spans are not matched. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-code-blocks-preview.

export const extractCodeBlocksTool = {
  slug: "x402-extract-code-blocks",
  path: "/api/x402/x402-extract-code-blocks",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Code Blocks",
  tags: ["text", "dev"],
  description:
    "Pull fenced code blocks out of markdown text, offline. Docs, READMEs and agent transcripts carry fenced blocks like ```python ... ```. text= returns each fenced block found, deduplicated, with first-seen position, the language tag if one was written, the code as-is and its line count. Unclosed fences are skipped and inline backtick spans are not matched. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-code-blocks-preview.",
  params: {
    text: { description: "Text to scan", example: "run this:\n```python\nprint('hi')\n```\ndone" },
  },
  required: [],
  exampleQuery: { text: "```python\nprint('hi')\n```" },
  outputSchema: { type: "object", properties: { blocks: { type: "array" }, count: { type: "number" } }, required: ["blocks", "count"] },
  outputExample: {
      "blocks": [
        {
          "lang": "python",
          "code": "print('hi')",
          "line_count": 1,
          "first_at": 0
        }
      ],
      "count": 1
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    const re = /^([ \t]*`{3,})([A-Za-z0-9_+#-]*)[^\n]*\n([\s\S]*?)\n[ \t]*\1[^\n]*$/gm;
    for (const m of v.text.matchAll(re)) {
      const lang = m[2] || null;
      const code = m[3];
      const key = code;
      if (seen.has(key)) continue;
      seen.set(key, {
        lang,
        code,
        line_count: code.split("\n").length,
        first_at: m.index,
      });
    }
    const blocks = [...seen.values()];
    return { ok: true, result: { blocks, count: blocks.length } };
  },
};
