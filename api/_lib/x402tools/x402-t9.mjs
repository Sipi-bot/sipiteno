// x402-t9: convert text to old-phone T9 keypad digits and
// expand digit sequences to their letters, offline. Predictive
// texting puzzles, legacy SMS archives and word games use T9.
// Send text= to encode (hello becomes 43556), or digits= to
// get the letter group for each digit position (2=abc, 3=def, 4=ghi,
// 5=jkl, 6=mno, 7=pqrs, 8=tuv, 9=wxyz). Decoding a digit
// sequence alone is ambiguous, so expansion returns the
// letters, not a single word. Deterministic, no network.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-t9-preview.

export const t9Tool = {
  slug: "x402-t9",
  path: "/api/x402/x402-t9",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 T9",
  tags: ["text", "data"],
  description:
    "Convert text to old-phone T9 keypad digits and expand digit sequences to their letters, offline. Predictive texting puzzles, legacy SMS archives and word games use T9. Send text= to encode (hello becomes 43556), or digits= to get the letter group for each digit position (43556 becomes ghi def jkl jkl mno). Decoding digits alone is ambiguous, so expansion returns the letters, not one word. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-t9-preview.",
  params: {
    text: { description: "Text to encode to digits", example: "hello" },
    digits: { description: "Digit sequence to expand", example: "43556" },
  },
  required: [],
  exampleQuery: { text: "hello" },
  outputSchema: { type: "object", properties: { result: { type: "string" } }, required: ["result"] },
  outputExample: {
      "result": "43556"
    },
  validate(q) {
    if (q?.text !== undefined && q?.text !== "") {
      const t = String(q.text);
      if (t.length > 5000) return { ok: false, error: "too_long" };
      return { ok: true, value: { text: t } };
    }
    const d = String(q?.digits ?? "");
    if (!d.trim()) return { ok: false, error: "missing_input" };
    if (!/^[2-9\s]+$/.test(d)) return { ok: false, error: "bad_input" };
    if (d.length > 20000) return { ok: false, error: "too_long" };
    return { ok: true, value: { digits: d } };
  },
  async run(v) {
    const KEYS = { a: "2", b: "2", c: "2", d: "3", e: "3", f: "3", g: "4", h: "4", i: "4", j: "5", k: "5", l: "5", m: "6", n: "6", o: "6", p: "7", q: "7", r: "7", s: "7", t: "8", u: "8", v: "8", w: "9", x: "9", y: "9", z: "9" };
    const LETTERS = { "2": "abc", "3": "def", "4": "ghi", "5": "jkl", "6": "mno", "7": "pqrs", "8": "tuv", "9": "wxyz" };
    if (v.text !== undefined) {
      const out = [];
      for (const ch of v.text.toLowerCase()) {
        if (ch === " ") out.push(" ");
        else if (/[2-9]/.test(ch)) out.push(ch);
        else {
          const d = KEYS[ch];
          if (!d) return { ok: false, status: 400, error: "bad_input", body: { character: ch } };
          out.push(d);
        }
      }
      return { ok: true, result: { result: out.join("") } };
    }
    const seq = v.digits.trim();
    const letters = [...seq].map((d) => LETTERS[d]);
    return { ok: true, result: { sequence: seq, letters, note: "expansion only: T9 decoding without a dictionary is ambiguous" } };
  },
};
