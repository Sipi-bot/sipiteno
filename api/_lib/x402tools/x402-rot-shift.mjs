// x402-rot-shift: rot13, rot-N and atbash, offline.
// Agents run into rot13 spoilers, puzzle answers, CTF hints and old
// forum posts all the time and burn tokens asking a model to "decode
// rot13" when it is pure arithmetic. Send text with shift=13 (default,
// rot13) or any integer; letters shift with case preserved, everything
// else passes through. Decoding is the same call with a negative shift
// (rot13 is its own inverse). shift=atbash flips a-z. Deterministic,
// no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-rot-shift-preview.

const A_LOWER = "abcdefghijklmnopqrstuvwxyz";
const A_UPPER = A_LOWER.toUpperCase();
const ATBASH = A_LOWER.split("").reverse().join("");

export const rotShiftTool = {
  slug: "x402-rot-shift",
  path: "/api/x402/x402-rot-shift",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Rot Shift",
  tags: ["text", "cipher", "dev"],
  description:
    "rot13, rot-N and atbash, offline. Send text with shift=13 (default, rot13) or any integer: letters shift with case preserved, everything else passes through. Decoding is the same call with a negative shift (rot13 is its own inverse). shift=atbash flips a-z. For spoilers, puzzle answers, CTF hints and old forum posts that a model burns tokens decoding. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-rot-shift-preview.",
  params: {
    text: { description: "The text to transform", example: "Uryyb Jbeyq" },
    shift: { description: "13 (default), any integer, or atbash", example: "13" },
  },
  required: ["text"],
  exampleQuery: { text: "Uryyb Jbeyq" },
  outputSchema: {
    type: "object",
    properties: { result: { type: "string" }, shift: { type: "string" } },
    required: ["result", "shift"],
  },
  outputExample: {
      "result": "Hello World",
      "shift": "13"
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 20000) return { ok: false, error: "too_long" };
    let shift = String(q?.shift ?? "13").trim().toLowerCase();
    if (shift === "atbash") return { ok: true, value: { text, shift: "atbash" } };
    let n = parseInt(shift, 10);
    if (shift !== "" && shift !== "13" && isNaN(n)) return { ok: false, error: "invalid_shift", hint: "integer or atbash" };
    if (isNaN(n)) n = 13;
    if (Math.abs(n) > 1000000) return { ok: false, error: "shift_out_of_range" };
    return { ok: true, value: { text, shift: String(((n % 26) + 26) % 26) } };
  },
  async run(v) {
    const isAtbash = v.shift === "atbash";
    const n = isAtbash ? 0 : parseInt(v.shift, 10) % 26;
    const map = new Map();
    if (isAtbash) {
      for (let i = 0; i < 26; i++) { map.set(A_LOWER[i], ATBASH[i]); map.set(A_UPPER[i], ATBASH[i].toUpperCase()); }
    } else {
      for (let i = 0; i < 26; i++) { map.set(A_LOWER[i], A_LOWER[(i + n) % 26]); map.set(A_UPPER[i], A_UPPER[(i + n) % 26]); }
    }
    const result = String(v.text).replace(/[a-zA-Z]/g, (ch) => map.get(ch));
    return { ok: true, result: { result, shift: v.shift } };
  },
};
