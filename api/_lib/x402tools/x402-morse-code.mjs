// x402-morse-code: encode text to Morse code and decode Morse
// back to text, offline. Radio hobbyists, game puzzles, escape
// rooms and ham radio notes use Morse. Send text= to encode
// (letters A-Z, digits 0-9, and . , ? ! : ' - / ( ) & = + " @),
// or morse=... to decode, where letters are separated by a
// space and words by / or | (e.g. morse=.... .. / -.. ---).
// Unknown characters are rejected with bad_input. Deterministic,
// no network. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-morse-code-preview.

export const morseCodeTool = {
  slug: "x402-morse-code",
  path: "/api/x402/x402-morse-code",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Morse Code",
  tags: ["text", "data"],
  description:
    "Encode text to Morse code and decode Morse back to text, offline. Radio hobbyists, game puzzles, escape rooms and ham radio notes use Morse. Send text= to encode (letters A-Z, digits 0-9, and common punctuation), or morse=... to decode, where letters are separated by a space and words by / or |. Unknown characters are rejected with bad_input. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-morse-code-preview.",
  params: {
    text: { description: "Text to encode", example: "SOS" },
    morse: { description: "Morse to decode", example: "... --- ..." },
  },
  required: [],
  exampleQuery: { text: "SOS" },
  outputSchema: { type: "object", properties: { result: { type: "string" } }, required: ["result"] },
  outputExample: {
      "result": "... --- ..."
    },
  validate(q) {
    if (q?.text !== undefined && q?.text !== "") {
      const t = String(q.text);
      if (t.length > 5000) return { ok: false, error: "too_long" };
      return { ok: true, value: { text: t } };
    }
    const m = String(q?.morse ?? "");
    if (!m.trim()) return { ok: false, error: "missing_input" };
    if (!/^[.\-\s\/|]+$/.test(m)) return { ok: false, error: "bad_input" };
    if (m.length > 20000) return { ok: false, error: "too_long" };
    return { ok: true, value: { morse: m } };
  },
  async run(v) {
    const TABLE = { A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.", ".": ".-.-.-", ",": "--..--", "?": "..--..", "!": "-.-.--", ":": "---...", "'": ".----.", "-": "-....-", "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...", "=": "-...-", "+": ".-.-.", '"': ".-..-.", "@": ".--.-." };
    const REV = Object.fromEntries(Object.entries(TABLE).map(([k, c]) => [c, k]));
    if (v.text !== undefined) {
      const up = v.text.toUpperCase();
      const out = [];
      for (const ch of up) {
        if (ch === " ") out.push("/");
        else {
          const code = TABLE[ch];
          if (!code) return { ok: false, status: 400, error: "bad_input", body: { character: ch } };
          out.push(code);
        }
      }
      return { ok: true, result: { result: out.join(" ") } };
    }
    const words = v.morse.trim().split(/\s*\/+\s*|\s*\|+\s*/).filter(Boolean);
    const out = [];
    for (const w of words) {
      const letters = w.trim().split(/\s+/).filter(Boolean);
      const word = letters.map((l) => {
        const ch = REV[l];
        if (!ch) return { err: l };
        return ch;
      });
      if (word.some((x) => typeof x === "object")) return { ok: false, status: 400, error: "bad_input", body: { code: word.find((x) => typeof x === "object").err } };
      out.push(word.join(""));
    }
    return { ok: true, result: { result: out.join(" ") } };
  },
};
