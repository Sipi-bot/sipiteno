// x402-sentences: split text into sentences, offline.
// Agents chunk long documents for RAG or per-sentence review and end up
// splitting on naive ". " regex, which butchers "Dr. Smith paid $3.14 in
// the U.S.A. on Dec. 5th". Send text= and get an array of sentences with
// start/end offsets, plus the count. Common abbreviations (Dr, Mr, Mrs,
// Ms, Prof, St, vs, e.g, i.e, etc, Fig, approx), decimal numbers,
// initials and common acronyms are kept intact. mode=indexes also
// returns per-sentence word counts. Deterministic, no external calls.
// Charged $0.002 USDC on Base. Preview at /api/x402/x402-sentences-preview.

const ABBREV = new Set(["dr", "mr", "mrs", "ms", "mx", "prof", "sr", "jr", "st", "mt", "vs", "eg", "ie", "etc", "fig", "approx", "al", "inc", "ltd", "co", "dept", "univ", "assn", "bros", "no", "vol", "ed", "pp", "cf", "ca", "min", "max", "sec", "hrs", "dec", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov"]);

export const sentencesTool = {
  slug: "x402-sentences",
  path: "/api/x402/x402-sentences",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Sentences",
  tags: ["text", "dev", "nlp"],
  description:
    "Split text into sentences, offline. Naive \". \" splitting butchers \"Dr. Smith paid $3.14 in the U.S.A. on Dec. 5th\"; this handles common abbreviations (Dr, Mr, Prof, e.g, etc), decimal numbers, initials and acronyms. Send text= and get the sentence array with start/end character offsets, the count, and per-sentence word counts. For RAG chunking and per-sentence review. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-sentences-preview.",
  params: {
    text: { description: "The text to split", example: "Dr. Smith paid $3.14 in the U.S.A. on Dec. 5th. Then he left." },
    mode: { description: "basic (default) or indexes", example: "indexes" },
  },
  required: ["text"],
  exampleQuery: { text: "Dr. Smith paid $3.14 in the U.S.A. on Dec. 5th. Then he left." },
  outputSchema: {
    type: "object",
    properties: { count: { type: "number" }, sentences: { type: "array", items: { type: "string" } } },
    required: ["count", "sentences"],
  },
  outputExample: {
      "count": 2,
      "sentences": [
        "Dr. Smith paid $3.14 in the U.S.A. on Dec. 5th.",
        "Then he left."
      ]
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 30000) return { ok: false, error: "too_long" };
    const mode = String(q?.mode || "basic").toLowerCase();
    if (!["basic", "indexes"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "basic or indexes" };
    return { ok: true, value: { text, mode } };
  },
  async run(v) {
    const text = v.text;
    const out = [];
    let start = 0;
    const isBoundary = (idx) => {
      const ch = text[idx - 1];
      if (!".!?".includes(ch)) return false;
      let k = idx - 1;
      if (ch === "." && text[idx - 2] === "." && text[idx - 3] === ".") return true;
      let letters = "";
      while (k >= 0 && /[A-Za-z.]/.test(text[k])) { letters = text[k].toLowerCase() + letters; k--; }
      const word = letters.replace(/\./g, "");
      if (ABBREV.has(word)) return false;
      const after = text.slice(idx).match(/^\s+(\S)/);
      if (!after) return false;
      const nxt = after[1];
      if (word.length <= 2 && /^[A-Z]/.test(text[k + 1] || "") && /^[A-Z]/.test(nxt) && k >= 0 && /\s/.test(text[k])) return false;
      if (/^[a-z]$/.test(word) && k >= 0 && /[A-Z]/.test(text[k])) return false;
      if (/[0-9]/.test(nxt)) return false;
      if (/[a-z]/.test(nxt)) return false;
      return true;
    };
    for (let j = start + 1; j <= text.length; j++) {
      const isEnd = j === text.length;
      if (!isEnd && !isBoundary(j)) continue;
      const seg = text.slice(start, j);
      if (seg.trim()) out.push([start, j]);
      if (isEnd) break;
      start = j;
    }
    const sentences = out.map(([a, b]) => text.slice(a, b).trim()).filter(Boolean);
    const result = { count: sentences.length, sentences };
    if (v.mode === "indexes") result.indexes = out.map(([a, b], n) => ({ i: n + 1, start: a, end: b, text: text.slice(a, b).trim(), words: text.slice(a, b).trim().split(/\s+/).filter(Boolean).length }));
    return { ok: true, result };
  },
};
