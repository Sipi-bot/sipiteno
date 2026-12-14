// x402-sort-lines: sort the lines of a text block, offline.
// Agents clean lists, logs and keyword dumps. Send text= and get the
// lines sorted: order=alpha (default), reverse, numeric or length;
// case-insensitive by default (case=true for strict byte order);
// dedupe=true removes duplicates after sorting; keep_blanks=false
// drops empty lines (default). Also returns line count. Deterministic,
// no external calls. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-sort-lines-preview.

export const sortLinesTool = {
  slug: "x402-sort-lines",
  path: "/api/x402/x402-sort-lines",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Sort Lines",
  tags: ["text", "dev"],
  description:
    "Sort the lines of a text block, offline. order=alpha (default), reverse, numeric or length; case-insensitive by default, case=true for strict byte order; dedupe=true removes duplicates after sorting; keep_blanks=false drops empty lines (default). Returns the sorted text plus the line count. For cleaning lists, logs and keyword dumps without a spreadsheet. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-sort-lines-preview.",
  params: {
    text: { description: "The text whose lines to sort", example: "banana\napple\ncherry" },
    order: { description: "alpha (default), reverse, numeric or length", example: "alpha" },
    case: { description: "true for case-sensitive byte order (default insensitive)", example: "false" },
    dedupe: { description: "true to drop duplicate lines", example: "false" },
  },
  required: ["text"],
  exampleQuery: { text: "banana\napple\ncherry", order: "alpha" },
  outputSchema: { type: "object", properties: { text: { type: "string" }, lines: { type: "number" } }, required: ["text", "lines"] },
  outputExample: {
      "text": "apple\nbanana\ncherry",
      "lines": 3
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 100000) return { ok: false, error: "too_long" };
    const order = String(q?.order || "alpha").toLowerCase();
    if (!["alpha", "reverse", "numeric", "length"].includes(order)) return { ok: false, error: "invalid_order", hint: "alpha, reverse, numeric or length" };
    const opts = {
      caseSensitive: String(q?.case || "").toLowerCase() === "true",
      dedupe: String(q?.dedupe || "").toLowerCase() === "true",
      keepBlanks: String(q?.keep_blanks || "").toLowerCase() === "true",
    };
    return { ok: true, value: { text, order, ...opts } };
  },
  async run(v) {
    let lines = v.text.split(/\r?\n/);
    if (!v.keepBlanks) lines = lines.filter((l) => l.trim() !== "");
    const key = (l) => (v.caseSensitive ? l : l.toLowerCase());
    if (v.order === "alpha") lines.sort((a, b) => key(a).localeCompare(key(b)));
    else if (v.order === "reverse") lines.sort((a, b) => key(b).localeCompare(key(a)));
    else if (v.order === "length") lines.sort((a, b) => a.length - b.length || key(a).localeCompare(key(b)));
    else if (v.order === "numeric") lines.sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0) || key(a).localeCompare(key(b)));
    if (v.dedupe) lines = [...new Set(lines)];
    return { ok: true, result: { text: lines.join("\n"), lines: lines.length } };
  },
};
