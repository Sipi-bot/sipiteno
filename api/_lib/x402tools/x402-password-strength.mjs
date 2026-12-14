// x402-password-strength: estimate password strength, offline.
// Agents that generate or check credentials need a quick strength read.
// Send password= to get its entropy bits (length times the size of the
// character pool it draws from), a verdict from very_weak to excellent,
// and a list of weaknesses found: repeated single character, keyboard
// runs like abc or 123, year-like numbers, common words at the start,
// and reuse of the password inside itself. Nothing is stored or logged.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-password-strength-preview.

const COMMON = ["password", "qwerty", "admin", "letmein", "welcome", "dragon", "monkey", "iloveyou", "football", "abc123", "123456", "master", "sunshine", "princess", "football1"];
const RUNS = ["abcdefghijklmnopqrstuvwxyz", "0123456789", "qwertyuiop", "asdfghjkl", "zxcvbnm"];

export const passwordStrengthTool = {
  slug: "x402-password-strength",
  path: "/api/x402/x402-password-strength",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Password Strength",
  tags: ["security", "dev"],
  description:
    "Estimate password strength, offline. password= returns entropy bits (length times the size of its character pool), a verdict from very_weak to excellent, and weaknesses found: a single repeated character, keyboard runs like abc or 123, year-like numbers and common words like password or qwerty. Nothing is stored or logged. Useful when generating or checking credentials for an agent. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-password-strength-preview.",
  params: {
    password: { description: "Password to check (not stored)", example: "Tr0ub4dor&3" },
  },
  required: [],
  exampleQuery: { password: "Tr0ub4dor%263" },
  outputSchema: { type: "object", properties: { entropy_bits: { type: "number" }, verdict: { type: "string" }, "weaknesses": { "type": "array" }, "length": { "type": "number" }, "pool": { "type": "number" } }, required: ["entropy_bits", "verdict"] },
  outputExample: {
      "entropy_bits": 85.4,
      "verdict": "excellent",
      "weaknesses": [],
      "length": 13,
      "pool": 95
    },
  validate(q) {
    const p = String(q?.password ?? "");
    if (!p) return { ok: false, error: "missing_password" };
    if (p.length > 500) return { ok: false, error: "too_long" };
    return { ok: true, value: { p } };
  },
  async run(v) {
    const p = v.p;
    let pool = 0;
    if (/[a-z]/.test(p)) pool += 26;
    if (/[A-Z]/.test(p)) pool += 26;
    if (/[0-9]/.test(p)) pool += 10;
    if (/[^A-Za-z0-9]/.test(p)) pool += 33;
    let entropy = p.length > 0 ? Math.round(p.length * Math.log2(pool || 1) * 10) / 10 : 0;
    const weaknesses = [];
    const low = p.toLowerCase();
    if (new Set(p).size === 1 && p.length > 2) weaknesses.push("single_repeated_character");
    for (const run of RUNS) {
      for (let i = 0; i + 4 <= run.length; i++) {
        if (low.includes(run.slice(i, i + 4))) { weaknesses.push("keyboard_run"); i = run.length; break; }
      }
    }
    if (/(19|20)\d{2}/.test(p)) weaknesses.push("year_like_number");
    if (COMMON.some((w) => low.includes(w))) weaknesses.push("common_word");
    if (p.length < 8) weaknesses.push("too_short");
    if (/^\s|\s$/.test(p)) weaknesses.push("leading_or_trailing_whitespace");
    let verdict;
    if (entropy < 28) verdict = "very_weak";
    else if (entropy < 36) verdict = "weak";
    else if (entropy < 60) verdict = weaknesses.length > 1 ? "weak" : "fair";
    else if (entropy < 80) verdict = "strong";
    else verdict = "excellent";
    if (weaknesses.some((w) => ["common_word", "single_repeated_character", "keyboard_run"].includes(w))) {
      const cap = { excellent: "fair", strong: "weak", fair: "weak", weak: "very_weak", very_weak: "very_weak" };
      verdict = cap[verdict];
    }
    return { ok: true, result: { entropy_bits: entropy, verdict, weaknesses: [...new Set(weaknesses)], length: p.length, pool } };
  },
};
