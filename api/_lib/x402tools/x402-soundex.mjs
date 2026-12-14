// x402-soundex: American Soundex phonetic codes, offline.
// Agents match person and company names that are spelled differently.
// Send soundex= with a word to get its classic Soundex code (B250 style).
// Send a= and b= to compare two words: both codes plus a verdict - codes
// equal, codes similar (edit distance 1), or different. Uppercase input,
// digits and punctuation are ignored. Deterministic, no external calls.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-soundex-preview.

function soundex(word) {
  const s = String(word).toUpperCase().replace(/[^A-Z]/g, "");
  if (!s) return null;
  const first = s[0];
  const codes = { B: "1", F: "1", P: "1", V: "1", C: "2", G: "2", J: "2", K: "2", Q: "2", S: "2", X: "2", Z: "2", D: "3", T: "3", L: "4", M: "5", N: "5", R: "6" };
  const vowels = "AEIOUY";
  const HW = "HW";
  let out = first;
  let prevCode = codes[first] || "";
  let prevWasVowel = vowels.includes(first);
  for (let i = 1; i < s.length && out.length < 4; i++) {
    const ch = s[i];
    const code = codes[ch] || "";
    if (vowels.includes(ch)) { prevWasVowel = true; prevCode = code; continue; }
    if (HW.includes(ch)) continue;
    if (code && code !== prevCode) out += code;
    if (!code && !vowels.includes(ch)) continue;
    if (prevWasVowel && code === prevCode) { /* H/W rule: same consonant across vowel counts */ }
    prevCode = code;
    prevWasVowel = false;
  }
  return (out + "000").slice(0, 4);
}

function lev(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export const soundexTool = {
  slug: "x402-soundex",
  path: "/api/x402/x402-soundex",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Soundex",
  tags: ["text", "dev"],
  description:
    'American Soundex phonetic codes, offline. soundex= with a word returns its classic code like B250 for "Robert", so names spelled differently can match. a= and b= compare two words: both codes plus a verdict - "match" when codes are equal, "close" when codes differ by one character, "different" otherwise, with the code edit distance. For deduping contact lists and name matching. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-soundex-preview.',
  params: {
    soundex: { description: "Word to encode", example: "Robert" },
    a: { description: "First word to compare (with b=)", example: "Smith" },
    b: { description: "Second word to compare", example: "Smyth" },
  },
  required: [],
  exampleQuery: { soundex: "Robert" },
  outputSchema: { type: "object", properties: {
    "a": {"type":"string","nullable":true},
    "b": {"type":"string","nullable":true},
    "code_distance": {"type":"number"},
    "verdict": {"type":"string","nullable":true}, code: { type: "string" }, "input": { "type": "string" } }, required: ["code"] },
  outputExample: {
      "code": "R163",
      "input": "Robert"
    },
  validate(q) {
    if (q?.soundex !== undefined && String(q.soundex).trim() !== "") {
      if (String(q.soundex).length > 500) return { ok: false, error: "too_long" };
      return { ok: true, value: { kind: "one", w: String(q.soundex).trim() } };
    }
    if (q?.a !== undefined && q?.b !== undefined && String(q.a).trim() !== "" && String(q.b).trim() !== "") {
      if (String(q.a).length > 500 || String(q.b).length > 500) return { ok: false, error: "too_long" };
      return { ok: true, value: { kind: "pair", a: String(q.a).trim(), b: String(q.b).trim() } };
    }
    return { ok: false, error: "missing_input", hint: "soundex= or a=&b=" };
  },
  async run(v) {
    if (v.kind === "one") {
      const code = soundex(v.w);
      if (!code) return { ok: false, error: "no_letters" };
      return { ok: true, result: { code, input: v.w } };
    }
    const ca = soundex(v.a), cb = soundex(v.b);
    if (!ca || !cb) return { ok: false, error: "no_letters", hint: "at least one letter A-Z per word" };
    const d = lev(ca, cb);
    const verdict = d === 0 ? "match" : d === 1 ? "close" : "different";
    return { ok: true, result: { a: { input: v.a, code: ca }, b: { input: v.b, code: cb }, code_distance: d, verdict } };
  },
};
