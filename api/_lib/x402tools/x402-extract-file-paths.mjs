// x402-extract-file-paths: pull file paths out of text, offline.
// Logs, error traces and tickets carry paths like
// /var/log/app.log, ./src/index.js, C:\Users\me\file.txt or
// ~/notes/todo.md. Send text= to get each path found,
// deduplicated, with first-seen position and a style tag: posix,
// windows, relative (./ or ../), or home (~). Segments are
// validated, so lone slashes or bare words stay out. No network,
// deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-file-paths-preview.

export const extractFilePathsTool = {
  slug: "x402-extract-file-paths",
  path: "/api/x402/x402-extract-file-paths",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract File Paths",
  tags: ["text", "dev"],
  description:
    "Pull file paths out of text, offline. Logs, error traces and tickets carry paths like /var/log/app.log or ./src/index.js. text= returns each path found, deduplicated, with first-seen position and a style tag: posix for leading slash, windows for drive letters or backslashes, relative for ./ or ../ starts, home for ~. Segments are validated, so lone slashes, URLs or bare words stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-file-paths-preview.",
  params: {
    text: { description: "Text to scan", example: "error in /var/log/app.log and ./src/index.js" },
  },
  required: [],
  exampleQuery: { text: "error in /var/log/app.log check" },
  outputSchema: { type: "object", properties: { paths: { type: "array" }, count: { type: "number" } }, required: ["paths", "count"] },
  outputExample: {
      "paths": [
        {
          "path": "/var/log/app.log",
          "style": "posix",
          "first_at": 9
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
    const SEG = "[\\w.@+-]+";
    const seen = new Map();
    const patterns = [
      { re: new RegExp(`(?<![\\w./~-])~/(?:${SEG}/)*${SEG}`, "g"), style: "home" },
      { re: new RegExp(`(?<![\\w./~-])\\.{1,2}/(?:${SEG}/)*${SEG}`, "g"), style: "relative" },
      { re: new RegExp(`(?<![\\w/~-])[A-Za-z]:\\\\(?:[^\\s:\\\\"|<>?*]+\\\\)*[^\\s:\\\\"|<>?*]+`, "g"), style: "windows" },
      { re: new RegExp(`(?<![\\w.~/-])/(?:${SEG}/)+${SEG}`, "g"), style: "posix" },
    ];
    for (const { re, style } of patterns) {
      for (const m of v.text.matchAll(re)) {
        const raw = m[0];
        if (/\.(png|jpg|jpeg|gif|svg|css)$/i.test(raw) === null) { /* keep all */ }
        const key = raw;
        if (seen.has(key)) continue;
        seen.set(key, { path: raw, style, first_at: m.index });
      }
    }
    const paths = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { paths, count: paths.length } };
  },
};
