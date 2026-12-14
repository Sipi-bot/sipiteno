// x402-extract-emojis: pull emoji graphemes out of text, offline.
// Social posts, reviews and chat logs carry emoji sentiment: 🎉,
// 👍🏽, 👨‍💻 or country flags 🇺🇦. Send text= to get each emoji
// found, deduplicated, with first-seen position and a count of
// how many times it appeared. Multi-codepoint sequences are kept
// whole: skin-tone modifiers, ZWJ families like 👨‍👩‍👧 and
// regional-indicator flags stay one grapheme instead of falling
// apart into broken parts. Each entry gets a flag marker on flag
// emoji. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-emojis-preview.

export const extractEmojisTool = {
  slug: "x402-extract-emojis",
  path: "/api/x402/x402-extract-emojis",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Emojis",
  tags: ["text", "social"],
  description:
    "Pull emoji graphemes out of text, offline. Social posts, reviews and chat logs carry emoji sentiment. text= returns each emoji found, deduplicated, with first-seen position and a total count. Multi-codepoint sequences stay whole: skin-tone modifiers, ZWJ families and regional-indicator flags are one grapheme instead of broken parts, and flag emoji get a flag marker. Counts across the text included. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-emojis-preview.",
  params: {
    text: { description: "Text to scan", example: "great launch 🎉🎉 thanks 👍🏽 from 🇺🇦" },
  },
  required: [],
  exampleQuery: { text: "great launch 🎉🎉 thanks 👍🏽" },
  outputSchema: { type: "object", properties: { emojis: { type: "array" }, count: { type: "number" }, "total": { "type": "number" } }, required: ["emojis", "count"] },
  outputExample: {
      "emojis": [
        {
          "emoji": "🎉",
          "occurrences": 2,
          "first_at": 13
        },
        {
          "emoji": "👍🏽",
          "occurrences": 1,
          "first_at": 23
        }
      ],
      "count": 2,
      "total": 3
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    let total = 0;
    const isEmojiCp = (cp) =>
      (cp >= 0x1f300 && cp <= 0x1faff) ||
      (cp >= 0x2600 && cp <= 0x27bf) ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      (cp >= 0x1f1e6 && cp <= 0x1f1ff) ||
      cp === 0x200d ||
      (cp >= 0x1f3fb && cp <= 0x1f3ff) ||
      (cp >= 0x1f900 && cp <= 0x1f9ff) ||
      cp === 0x2b50 ||
      cp === 0x2764;
    const isJoiner = (cp) =>
      cp === 0x200d ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      (cp >= 0x1f3fb && cp <= 0x1f3ff);
    const isRegional = (cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff;
    const chars = [...v.text];
    const cps = chars.map((c) => c.codePointAt(0));
    let i = 0;
    while (i < chars.length) {
      if (!isEmojiCp(cps[i]) || isJoiner(cps[i])) {
        i++;
        continue;
      }
      let j = i;
      // extend: joiners (skin tone, variation selector, ZWJ) glue the
      // next emoji base; exactly two regional indicators form a flag.
      let flagDone = false;
      while (j + 1 < chars.length && !flagDone) {
        const nxt = cps[j + 1];
        if (isRegional(cps[j]) && isRegional(nxt)) {
          j++;
          flagDone = true;
        } else if (isJoiner(nxt)) {
          j++;
          if (j + 1 < chars.length && isEmojiCp(cps[j + 1]) && !isJoiner(cps[j + 1])) j++;
          else break;
        } else {
          break;
        }
      }
      const emoji = chars.slice(i, j + 1).join("");
      const cpsSeq = cps.slice(i, j + 1);
      const flag = cpsSeq.length === 2 && cpsSeq[0] >= 0x1f1e6 && cpsSeq[0] <= 0x1f1ff && cpsSeq[1] >= 0x1f1e6 && cpsSeq[1] <= 0x1f1ff;
      const key = cpsSeq.join(",");
      const hit = seen.get(key);
      if (hit) {
        hit.occurrences++;
      } else {
        seen.set(key, { emoji, occurrences: 1, first_at: i, ...(flag ? { flag: true } : {}) });
      }
      total++;
      i = j + 1;
    }
    const emojis = [...seen.values()];
    return { ok: true, result: { emojis, count: emojis.length, total } };
  },
};
