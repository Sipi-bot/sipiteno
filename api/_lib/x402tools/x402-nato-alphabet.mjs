// x402-nato-alphabet: encode text to the NATO phonetic
// alphabet and decode spelled words back, offline. Radio
// callsigns, aviation, customer service readbacks and games
// use NATO spellings. Send text= to encode (e.g. SOS becomes
// Sierra Oscar Sierra), or nato= to decode spelled words back,
// where words are separated by commas or newlines. Unknown
// characters are rejected with bad_input. Deterministic, no
// network. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-nato-alphabet-preview.

export const natoAlphabetTool = {
  slug: "x402-nato-alphabet",
  path: "/api/x402/x402-nato-alphabet",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 NATO Alphabet",
  tags: ["text", "data"],
  description:
    "Encode text to the NATO phonetic alphabet and decode spelled words back, offline. Radio callsigns, aviation, customer service readbacks and games use NATO spellings. Send text= to encode (e.g. SOS becomes Sierra Oscar Sierra), or nato= to decode spelled words back, where words are separated by commas or newlines. Unknown characters are rejected with bad_input. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-nato-alphabet-preview.",
  params: {
    text: { description: "Text to encode", example: "SOS" },
    nato: { description: "Spelled words to decode, comma separated", example: "Sierra, Oscar, Sierra" },
  },
  required: [],
  exampleQuery: { text: "SOS" },
  outputSchema: { type: "object", properties: { result: { type: "string" } }, required: ["result"] },
  outputExample: {
      "result": "Sierra Oscar Sierra"
    },
  validate(q) {
    if (q?.text !== undefined && q?.text !== "") {
      const t = String(q.text);
      if (t.length > 5000) return { ok: false, error: "too_long" };
      return { ok: true, value: { text: t } };
    }
    const n = String(q?.nato ?? "");
    if (!n.trim()) return { ok: false, error: "missing_input" };
    if (n.length > 10000) return { ok: false, error: "too_long" };
    return { ok: true, value: { nato: n } };
  },
  async run(v) {
    const NATO = { a: "Alfa", b: "Bravo", c: "Charlie", d: "Delta", e: "Echo", f: "Foxtrot", g: "Golf", h: "Hotel", i: "India", j: "Juliett", k: "Kilo", l: "Lima", m: "Mike", n: "November", o: "Oscar", p: "Papa", q: "Quebec", r: "Romeo", s: "Sierra", t: "Tango", u: "Uniform", v: "Victor", w: "Whiskey", x: "Xray", y: "Yankee", z: "Zulu", "0": "Zero", "1": "One", "2": "Two", "3": "Three", "4": "Four", "5": "Five", "6": "Six", "7": "Seven", "8": "Eight", "9": "Nine" };
    const REV = Object.fromEntries(Object.entries(NATO).map(([k, w]) => [w.toLowerCase(), k]));
    if (v.text !== undefined) {
      const out = [];
      for (const ch of v.text.toLowerCase()) {
        if (ch === " ") out.push("(space)");
        else {
          const w = NATO[ch];
          if (!w) return { ok: false, status: 400, error: "bad_input", body: { character: ch } };
          out.push(w);
        }
      }
      return { ok: true, result: { result: out.join(" ") } };
    }
    const words = v.nato.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
    const out = words.map((w) => {
      const ch = REV[w.toLowerCase()];
      if (!ch) return { err: w };
      return ch;
    });
    if (out.some((x) => typeof x === "object")) return { ok: false, status: 400, error: "bad_input", body: { word: out.find((x) => typeof x === "object").err } };
    return { ok: true, result: { result: out.join("") } };
  },
};
