// x402-number-words: turn spelled-out English numbers into digits, offline.
// Invoices, contracts and transcripts write amounts as words:
// "twenty-five dollars", "three hundred units", "one thousand
// two hundred". Send text= to get each number phrase found,
// deduplicated, with first-seen position, its digit value and the
// raw words as written. Handles units, teens, tens with hyphens
// and spaces, hundreds, thousands and millions, case-insensitive,
// so "Forty-Two" parses like "forty-two". Broken phrases like
// "hundred twenty five" without a leading unit are skipped. No
// network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-number-words-preview.

export const numberWordsTool = {
  slug: "x402-number-words",
  path: "/api/x402/x402-number-words",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Number Words",
  tags: ["text", "data"],
  description:
    "Turn spelled-out English numbers into digits, offline. Invoices, contracts and transcripts write amounts as words: twenty-five dollars, three hundred units. text= returns each number phrase found, deduplicated, with its position, digit value and raw words. Units, teens, hyphenated tens, hundreds, thousands and millions, case-insensitive. Broken phrases and bare prose words like one time are skipped. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-number-words-preview.",
  params: {
    text: { description: "Text to scan", example: "pay twenty-five dollars in three days" },
  },
  required: [],
  exampleQuery: { text: "pay twenty-five dollars in three days" },
  outputSchema: { type: "object", properties: { numbers: { type: "array" }, count: { type: "number" } }, required: ["numbers", "count"] },
  outputExample: {
      "numbers": [
        {
          "words": "twenty-five",
          "value": 25,
          "first_at": 4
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
    const WORDS = {
      zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
      eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
      fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
      nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
      sixty: 60, seventy: 70, eighty: 80, ninety: 90,
      hundred: 100, thousand: 1000, million: 1000000,
    };
    const seen = new Map();
    // list words with positions, then group consecutive number words
    // joined by a single space or hyphen; other chars end the group.
    const toks = [...v.text.matchAll(/[A-Za-z]+/g)].map((m) => ({ w: m[0], i: m.index }));
    let group = [];
    const flush = () => {
      if (group.length >= 2 || (group.length === 1 && v.text[group[0].i + group[0].w.length] === "-")) {
        let total = 0;
        let current = 0;
        let ok = false;
        let bad = false;
        for (const p of group) {
          const val = WORDS[p.w.toLowerCase()];
          if (val === undefined) {
            bad = true;
            break;
          }
          if (val === 100) {
            if (current === 0) {
              bad = true;
              break;
            }
            current *= 100;
            ok = true;
          } else if (val >= 1000) {
            if (current === 0) {
              bad = true;
              break;
            }
            total += current * val;
            current = 0;
            ok = true;
          } else {
            current += val;
          }
        }
        if (!bad && (ok || group.length > 1) && total + current > 0) {
          const raw = v.text.slice(group[0].i, group[group.length - 1].i + group[group.length - 1].w.length);
          const value = total + current;
          const key = value + ":" + group.map((g) => g.w.toLowerCase()).join("-");
          if (!seen.has(key)) {
            seen.set(key, { words: raw, value, first_at: group[0].i });
          }
        }
      }
      group = [];
    };
    let prevEnd = -2;
    for (const t of toks) {
      const isNum = t.w.toLowerCase() in WORDS;
      const gapOk = group.length === 0 || (t.i - prevEnd === 1 && /[ -]/.test(v.text[prevEnd]));
      if (isNum && gapOk) {
        group.push(t);
      } else {
        flush();
        if (isNum) group = [t];
      }
      prevEnd = t.i + t.w.length;
    }
    flush();
    const numbers = [...seen.values()];
    return { ok: true, result: { numbers, count: numbers.length } };
  },
};
