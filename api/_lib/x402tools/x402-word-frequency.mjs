// x402-word-frequency: top-N words with counts, offline.
// Agents writing SEO briefs, summaries or keyword reports need "what
// dominates this text" and hand-roll fragile regex counts. Send text=
// and get top-N word pairs [word, count] sorted by count then
// alphabetically: case-insensitive, punctuation stripped, numbers
// optional (include_numbers=true), words shorter than min_len=1 are
// dropped, common English stopwords skipped by default (stopwords=false
// to keep them), n=10 default (1-50). mode=full returns every word's
// count plus total tokens. Deterministic, no external calls. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-word-frequency-preview.

const STOP = new Set("a,an,the,and,or,but,if,then,else,when,at,by,for,with,about,against,between,into,through,during,before,after,above,below,to,from,up,down,in,out,on,off,over,under,again,further,once,here,there,all,any,both,each,few,more,most,other,some,such,no,nor,not,only,own,same,so,than,too,very,can,will,just,should,now,is,are,was,were,be,been,being,have,has,had,having,do,does,did,doing,of,it,its,this,that,these,those,i,you,he,she,we,they,them,his,her,their,our,your,my,me,us,as,am".split(","));

export const wordFrequencyTool = {
  slug: "x402-word-frequency",
  path: "/api/x402/x402-word-frequency",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Word Frequency",
  tags: ["text", "seo", "dev"],
  description:
    "Top-N words with counts, offline. Case-insensitive, punctuation stripped, common English stopwords skipped by default (stopwords=false keeps them), numbers optional, min word length filter, n=10 default (1-50). Returns top-N [word, count] pairs sorted by count then alphabetically; mode=full adds every word count plus totals. For SEO briefs, keyword reports and summaries. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-word-frequency-preview.",
  params: {
    text: { description: "The text to analyze", example: "The cat sat on the mat. The cat napped." },
    n: { description: "How many top words to return, 1-50, default 10", example: "10" },
    stopwords: { description: "false to keep stopwords (default: skip)", example: "false" },
    include_numbers: { description: "true to count numeric tokens", example: "true" },
    min_len: { description: "Minimum word length, default 1", example: "3" },
    mode: { description: "basic (default) or full", example: "full" },
  },
  required: ["text"],
  exampleQuery: { text: "The cat sat on the mat. The cat napped.", n: "3" },
  outputSchema: {
    type: "object",
    properties: { top: { type: "array", items: { type: "array" } }, tokens: { type: "number" }, unique: { type: "number" } },
    required: ["top", "tokens", "unique"],
  },
  outputExample: {
      "top": [
        [
          "cat",
          2
        ],
        [
          "mat",
          1
        ],
        [
          "napped",
          1
        ]
      ],
      "tokens": 5,
      "unique": 4
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 30000) return { ok: false, error: "too_long" };
    let n = parseInt(q?.n, 10);
    if (isNaN(n)) n = 10;
    if (n < 1 || n > 50) return { ok: false, error: "invalid_n", hint: "1..50" };
    const minLen = parseInt(q?.min_len, 10) || 1;
    if (minLen < 1 || minLen > 20) return { ok: false, error: "invalid_min_len", hint: "1..20" };
    const keepStop = String(q?.stopwords || "").toLowerCase() === "false";
    const nums = String(q?.include_numbers || "").toLowerCase() === "true";
    const mode = String(q?.mode || "basic").toLowerCase();
    if (!["basic", "full"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "basic or full" };
    return { ok: true, value: { text, n, minLen, keepStop, nums, mode } };
  },
  async run(v) {
    const raw = v.text.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);
    const counts = new Map();
    let tokens = 0;
    for (const w of raw) {
      const clean = w.replace(/^'+|'+$/g, "");
      if (!clean) continue;
      if (/^\d+$/.test(clean) && !v.nums) continue;
      if (clean.length < v.minLen) continue;
      if (!v.keepStop && STOP.has(clean)) continue;
      tokens++;
      counts.set(clean, (counts.get(clean) || 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const result = { top: sorted.slice(0, v.n), tokens, unique: counts.size };
    if (v.mode === "full") result.all = Object.fromEntries(sorted);
    return { ok: true, result };
  },
};
