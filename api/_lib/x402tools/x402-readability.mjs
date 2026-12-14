// x402-readability: readability scoring for text, offline.
// Agents that write or QA content need a number for "how hard is
// this to read": Flesch Reading Ease, Flesch-Kincaid Grade, word
// and sentence counts. Pure JS, no upstream, never rate-limited.
// Send text=... (URL-encoded, max 20000 chars). Charged $0.002
// USDC on Base. Preview at /api/x402/x402-readability-preview.

function countSyllables(word) {
  let s = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!s) return 0;
  if (s.length <= 3) return 1;
  s = s.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const m = s.match(/[aeiouy]{1,2}/g);
  return m ? m.length : 1;
}

export const readabilityTool = {
  slug: "x402-readability",
  path: "/api/x402/x402-readability",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Readability",
  tags: ["text", "writing", "content"],
  description:
    "Readability scoring, fully offline: Flesch Reading Ease, Flesch-Kincaid Grade, word/sentence counts, average sentence length. Send text=... URL-encoded (max 20000 chars). $0.002 USDC on Base. Preview at /api/x402/x402-readability-preview.",
  params: { text: { description: "text to score (URL-encoded)" } },
  required: ["text"],
  exampleQuery: { text: "The quick brown fox jumps over the lazy dog. It runs far." },
  outputSchema: { type: "object", properties: { flesch_ease: { type: "number" }, fk_grade: { type: "number" }, "reading_level": { "type": "string" }, "words": { "type": "number" }, "sentences": { "type": "number" }, "avg_sentence_length": { "type": "number" }, "unique_words": { "type": "number" } }, required: ["flesch_ease", "fk_grade"] },
  outputExample: {
      "flesch_ease": 102,
      "reading_level": "very easy",
      "fk_grade": 0.5,
      "words": 12,
      "sentences": 2,
      "avg_sentence_length": 6,
      "unique_words": 11
    },
  validate(q) {
    const text = String(q?.text ?? "").trim();
    if (!text) return { ok: false, error: "text_required" };
    if (text.length > 20000) return { ok: false, error: "text_too_long_max_20000" };
    return { ok: true, value: { text: text.slice(0, 20000) } };
  },
  async run(v) {
    const sentences = v.text.split(/[.!?]+[\s)"]*|\n+/).filter(s => s.trim()).length || 1;
    const words = v.text.split(/\s+/).filter(w => /[a-zA-Z]/.test(w));
    const wc = words.length || 1;
    const syllables = words.reduce((n, w) => n + countSyllables(w), 0);
    const asl = wc / sentences;
    const asw = syllables / wc;
    const ease = Math.round((206.835 - 1.015 * asl - 84.6 * asw) * 10) / 10;
    const grade = Math.round((0.39 * asl + 11.8 * asw - 15.59) * 10) / 10;
    const level = ease >= 90 ? "very easy" : ease >= 70 ? "easy" : ease >= 60 ? "plain" : ease >= 50 ? "fairly hard" : ease >= 30 ? "hard" : "very hard";
    return { ok: true, result: {
      flesch_ease: ease, reading_level: level,
      fk_grade: grade,
      words: wc, sentences, avg_sentence_length: Math.round(asl * 10) / 10,
      unique_words: new Set(words.map(w => w.toLowerCase())).size,
    } };
  },
};
