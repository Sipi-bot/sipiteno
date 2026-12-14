// x402-text-stats: raw text counts and word frequency, offline.
// Agents trim to token limits, check draft lengths and pick keywords
// with no tool to answer "how long is this and what does it repeat".
// Send text and get: characters (with and without spaces), words,
// sentences, lines, paragraphs, average and longest word, top-N word
// frequency (top=5, lowercase, punctuation stripped, stop words kept)
// and letter frequency. No readability scoring, no reading time:
// just the numbers. Deterministic, no external calls.
// Charged $0.002 USDC on Base. Preview at /api/x402/x402-text-stats-preview.

export const textStatsTool = {
  slug: "x402-text-stats",
  path: "/api/x402/x402-text-stats",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Text Stats",
  tags: ["text", "stats", "dev"],
  description:
    "Raw text counts and word frequency, offline. Characters (with and without spaces), words, sentences, lines, paragraphs, average word length, the longest word, top-N word frequency (lowercase, punctuation stripped, stop words kept) and letter frequency. No readability scoring: just the numbers. For token-limit trims, draft checks and spotting repeated words. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-text-stats-preview.",
  params: {
    text: { description: "The text to analyze", example: "To be or not to be." },
    top: { description: "How many top words, default 5", example: "5" },
  },
  required: ["text"],
  exampleQuery: { text: "To be or not to be." },
  outputSchema: {
    type: "object",
    properties: {
      characters: { type: "number" }, words: { type: "number" },
      top_words: { type: "object" }, "characters_no_spaces": { "type": "number" }, "sentences": { "type": "number" }, "lines": { "type": "number" }, "paragraphs": { "type": "number" }, "avg_word_length": { "type": "number" }, "longest_word": { "type": "string" }, "top_letters": { "type": "object" } },
    required: ["characters", "characters_no_spaces", "words", "sentences", "lines", "paragraphs"],
  },
  outputExample: {
      "characters": 19,
      "characters_no_spaces": 14,
      "words": 6,
      "sentences": 1,
      "lines": 1,
      "paragraphs": 1,
      "avg_word_length": 2.3,
      "longest_word": "not",
      "top_words": {
        "be": 2,
        "to": 2,
        "not": 1,
        "or": 1
      },
      "top_letters": {
        "o": 4,
        "t": 3,
        "b": 2,
        "e": 2,
        "n": 1
      }
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 30000) return { ok: false, error: "too_long" };
    let top = parseInt(q?.top, 10);
    if (isNaN(top) || top < 0) top = 5;
    if (top > 50) return { ok: false, error: "invalid_top", hint: "0..50" };
    return { ok: true, value: { text, top } };
  },
  async run(v) {
    const words = v.text.split(/\s+/).filter(Boolean);
    const sentences = v.text.split(/[.!?]+(?:\s|$)/).map((s) => s.trim()).filter(Boolean).length;
    const lines = v.text.split(/\r?\n/).length;
    const paragraphs = v.text.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean).length;
    const toObj = (m, n) => Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n));
    const wordMap = new Map();
    let longest = "";
    for (const w of words) {
      const k = w.toLowerCase().replace(/[^a-z0-9'’-]/g, "").replace(/^[-']+|[-']+$/g, "");
      if (!k) continue;
      wordMap.set(k, (wordMap.get(k) || 0) + 1);
      if (k.length > longest.length) longest = k;
    }
    const letterMap = new Map();
    for (const ch of v.text.toLowerCase()) if (/[a-z]/.test(ch)) letterMap.set(ch, (letterMap.get(ch) || 0) + 1);
    const nWords = words.length;
    const avg = nWords ? words.reduce((a, w) => a + w.length, 0) / nWords : 0;
    return { ok: true, result: {
      characters: v.text.length,
      characters_no_spaces: v.text.replace(/\s/g, "").length,
      words: nWords,
      sentences, lines, paragraphs,
      avg_word_length: Math.round(avg * 10) / 10,
      longest_word: longest || null,
      top_words: toObj(wordMap, v.top),
      top_letters: toObj(letterMap, v.top),
    } };
  },
};
