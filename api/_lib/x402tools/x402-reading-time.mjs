// x402-reading-time: word count and reading time, offline.
// Agents estimate how long a document takes to read or process. Send
// text= to get its word count, reading minutes at wpm= words per minute
// (default 225, the average adult), character count and a sentence
// estimate. Sentence count splits on ., ! and ? followed by space or end.
// The response also shows seconds for short texts. Deterministic, no
// external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-reading-time-preview.

export const readingTimeTool = {
  slug: "x402-reading-time",
  path: "/api/x402/x402-reading-time",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Reading Time",
  tags: ["text", "dev"],
  description:
    "Word count and reading time, offline. text= returns the word count, reading minutes at wpm= words per minute (default 225, the average adult), character count and a sentence estimate split on sentence-ending punctuation. Short reads also show seconds. Useful before summarizing or forwarding a document to a user. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-reading-time-preview.",
  params: {
    text: { description: "Text to measure", example: "Any document or article text" },
    wpm: { description: "Words per minute, default 225", example: "225" },
  },
  required: [],
  exampleQuery: { text: "One two three four five. Six seven." },
  outputSchema: { type: "object", properties: { words: { type: "number" }, minutes: { type: "number" }, "seconds": { "type": "number" }, "chars": { "type": "number" }, "sentences": { "type": "number" }, "wpm": { "type": "number" } }, required: ["words", "minutes"] },
  outputExample: {
      "words": 7,
      "minutes": 0.031,
      "seconds": 1.9,
      "chars": 35,
      "sentences": 2,
      "wpm": 225
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    const wpm = q?.wpm !== undefined && String(q.wpm).trim() !== "" ? Number(String(q.wpm).trim()) : 225;
    if (!Number.isFinite(wpm) || wpm < 10 || wpm > 2000) return { ok: false, error: "invalid_wpm", hint: "10 to 2000" };
    return { ok: true, value: { text, wpm } };
  },
  async run(v) {
    const words = (v.text.match(/[^\s]+/g) || []).length;
    const sentences = (v.text.match(/[.!?]+(\s|$)/g) || []).length || (v.text.trim() ? 1 : 0);
    const minutes = words / v.wpm;
    return {
      ok: true,
      result: { words, minutes: Math.round(minutes * 1000) / 1000, seconds: Math.round(minutes * 600) / 10, chars: v.text.length, sentences, wpm: v.wpm },
    };
  },
};
