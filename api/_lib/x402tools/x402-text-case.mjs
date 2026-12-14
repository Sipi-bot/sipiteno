// x402-text-case: convert text case in eight styles, offline.
// Agents rename things and reformat headings all day and get "I am a
// Sentence" messes from naive .title(). Send text= and mode= to get:
// title (smart: small words like "a", "of", "and" stay lowercase unless
// first or last), upper, lower, sentence, camel, pascal, snake, kebab
// and constant. For identifiers use camel/pascal/snake/kebab/constant:
// words are split on spaces, hyphens, underscores and camelCase
// boundaries first. Deterministic, no external calls. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-text-case-preview.

const SMALL = new Set("a,an,and,as,at,but,by,for,in,nor,of,on,or,per,the,to,vs,via,from,into,over,with".split(","));

function words(text) {
  return text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_\-]+/).map((w) => w.replace(/[^A-Za-z0-9']/g, "")).filter(Boolean);
}

const MODES = {
  title(text) {
    const parts = text.split(/(\s+)/);
    const idxs = parts.map((p) => p.trim() ? parts.slice(0, parts.indexOf(p)).join("").trim().split(/\s+/).filter(Boolean).length + (parts.indexOf(p) < 0 ? 0 : 0) : -1);
    const wordsArr = text.trim().split(/\s+/).filter(Boolean);
    const isSmall = (w) => SMALL.has(w.toLowerCase().replace(/[^a-z]/g, ""));
    let n = 0;
    return parts.map((p) => {
      if (!p.trim()) return p;
      const first = n === 0;
      const last = n === wordsArr.length - 1;
      n++;
      const small = isSmall(p) && !first && !last;
      return small ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
    }).join("");
  },
  upper(text) { return text.toUpperCase(); },
  lower(text) { return text.toLowerCase(); },
  sentence(text) { return text.toLowerCase().replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (m) => m.toUpperCase()); },
  camel(text) { return words(text).map((w, i) => i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(""); },
  pascal(text) { return words(text).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(""); },
  snake(text) { return words(text).map((w) => w.toLowerCase()).join("_"); },
  kebab(text) { return words(text).map((w) => w.toLowerCase()).join("-"); },
  constant(text) { return words(text).map((w) => w.toUpperCase()).join("_"); },
};

export const textCaseTool = {
  slug: "x402-text-case",
  path: "/api/x402/x402-text-case",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Text Case",
  tags: ["text", "dev"],
  description:
    "Convert text case in eight styles, offline. mode=title is smart: small words like 'a', 'of', 'and' stay lowercase unless first or last (no naive .title() messes). Also upper, lower, sentence, and identifiers: camel, pascal, snake, kebab, constant, which split words on spaces, hyphens, underscores and camelCase boundaries. Send text= and mode=. For headings, slugs and renames. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-text-case-preview.",
  params: {
    text: { description: "The text to convert", example: "the quick brown fox jumps" },
    mode: { description: "title (default), upper, lower, sentence, camel, pascal, snake, kebab, constant", example: "title" },
  },
  required: ["text"],
  exampleQuery: { text: "the quick brown fox jumps", mode: "title" },
  outputSchema: { type: "object", properties: { result: { type: "string" }, mode: { type: "string" } }, required: ["result", "mode"] },
  outputExample: {
      "result": "The Quick Brown Fox Jumps",
      "mode": "title"
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 10000) return { ok: false, error: "too_long" };
    const mode = String(q?.mode || "title").toLowerCase();
    if (!MODES[mode]) return { ok: false, error: "invalid_mode", hint: Object.keys(MODES).join(", ") };
    return { ok: true, value: { text, mode } };
  },
  async run(v) {
    return { ok: true, result: { result: MODES[v.mode](v.text), mode: v.mode } };
  },
};
