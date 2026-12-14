// x402-rot-cipher: rotate letters in text, offline. Puzzle
// solvers, CTF writeups and game hints carry ROT13, ROT-N and
// Atbash encodings. Send text= to get the rotated text (default
// ROT13), all 25 rotation variants at once with rot=all, or
// mode=atbash for the mirror alphabet. Digits and punctuation
// pass through unchanged. Deterministic, reversible, no network.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-rot-cipher-preview.

export const rotCipherTool = {
  slug: "x402-rot-cipher",
  path: "/api/x402/x402-rot-cipher",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Rot Cipher",
  tags: ["text", "data"],
  description:
    "Rotate letters in text, offline. Puzzle solvers, CTF writeups and game hints carry ROT13, ROT-N and Atbash encodings. Send text= to get the rotated text (default ROT13), all 25 rotation variants at once with rot=all, or mode=atbash for the mirror alphabet. Digits and punctuation pass through unchanged. Deterministic, reversible, no network. $0.002 USDC on Base. Preview at /api/x402/x402-rot-cipher-preview.",
  params: {
    text: { description: "Text to rotate", example: "Hello World" },
    rot: { description: "Shift 1-25 or all (default 13)", example: "13" },
    mode: { description: "rot (default) or atbash", example: "rot" },
  },
  required: ["text"],
  exampleQuery: { text: "Hello World" },
  outputSchema: { type: "object", properties: { result: { type: "string" }, variants: { type: "object" } }, required: ["result"] },
  outputExample: {
      "result": "Uryyb Jbeyq"
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 100000) return { ok: false, error: "too_long" };
    const mode = String(q?.mode ?? "rot").toLowerCase();
    if (!["rot", "atbash"].includes(mode)) return { ok: false, error: "bad_mode" };
    const rot = String(q?.rot ?? "13").toLowerCase();
    if (rot !== "all" && (!/^\d{1,2}$/.test(rot) || parseInt(rot, 10) < 1 || parseInt(rot, 10) > 25)) return { ok: false, error: "bad_rot" };
    return { ok: true, value: { text, rot, mode } };
  },
  async run(v) {
    const shift = (s, n) => s.replace(/[a-z]/gi, (c) => {
      const base = c <= "Z" ? 65 : 97;
      return String.fromCharCode(((c.charCodeAt(0) - base + n) % 26) + base);
    });
    const atbash = (s) => s.replace(/[a-z]/gi, (c) => {
      const base = c <= "Z" ? 65 : 97;
      return String.fromCharCode(base + 25 - (c.charCodeAt(0) - base));
    });
    if (v.mode === "atbash") return { ok: true, result: { result: atbash(v.text) } };
    if (v.rot === "all") {
      const variants = {};
      for (let n = 1; n <= 25; n++) variants[String(n)] = shift(v.text, n);
      return { ok: true, result: { result: variants["13"], variants } };
    }
    return { ok: true, result: { result: shift(v.text, parseInt(v.rot, 10)) } };
  },
};
