// x402-grammar-count: never ship "1 apples" or "5 message(s)" again.
// Agents write user-facing strings all day: "You have 3 new notifications",
// "2 files uploaded", "1 person joined". Getting singular/plural and
// a/an right needs a rule table agents do not carry. Send a noun and a
// number: I return the correct form, the full count string, the singular
// and plural forms, and the right a/an article. Handles English irregulars
// (person/people, child/children, foot/feet, mouse/mice, knife/knives),
// -y to -ies, -es families, and words that never change (sheep, series).
// mode=plural|singular|article for a single transformation. Deterministic,
// no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-grammar-count-preview.

const IRREGULAR = {
  person: "people", child: "children", foot: "feet", tooth: "teeth",
  mouse: "mice", goose: "geese", man: "men", woman: "women",
  leaf: "leaves", knife: "knives", wife: "wives", life: "lives",
  wolf: "wolves", half: "halves", shelf: "shelves", loaf: "loaves",
  potato: "potatoes", tomato: "tomatoes", hero: "heroes", echo: "echoes",
  ox: "oxen", datum: "data", criterion: "criteria", phenomenon: "phenomena",
  axis: "axes", crisis: "crises", analysis: "analyses", thesis: "theses",
  alumnus: "alumni", cactus: "cacti", fungus: "fungi", nucleus: "nuclei",
};
const UNCHANGING = new Set(["sheep", "fish", "deer", "series", "species", "aircraft", "salmon", "trout", "bison", "moose", "offspring", "equipment", "information", "news", "advice"]);

function pluralize(word) {
  const w = word.toLowerCase();
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (UNCHANGING.has(w)) return w;
  if (/(s|x|z|ch|sh)$/i.test(w)) return w + "es";
  if (/[^aeiou]y$/i.test(w)) return w.slice(0, -1) + "ies";
  if (/(f)$/i.test(w) && !/(roof|chief|belief|proof|chef)$/i.test(w)) return w.slice(0, -1) + "ves";
  if (/(fe)$/i.test(w)) return w.slice(0, -2) + "ves";
  return w + "s";
}

function singularize(word) {
  const w = word.toLowerCase();
  for (const [k, v] of Object.entries(IRREGULAR)) if (v === w) return k;
  if (UNCHANGING.has(w)) return w;
  if (/ies$/i.test(w) && w.length > 3) return w.slice(0, -3) + "y";
  if (/(ches|shes|xes|zes|sses)$/i.test(w)) return w.slice(0, -2);
  if (/(oes|ves)$/i.test(w)) return w.slice(0, -2);
  if (/([^s])s$/i.test(w)) return w.slice(0, -1);
  return w;
}

function article(word) {
  return /^[aeiou]/i.test(word) ? "an" : "a";
}

export const grammarCountTool = {
  slug: "x402-grammar-count",
  path: "/api/x402/x402-grammar-count",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Grammar Count",
  tags: ["text", "grammar", "formatting", "dev"],
  description:
    "Never ship \"1 apples\" or \"5 message(s)\" again. Send a noun and a number and get the correct form, the count string, singular and plural, and the right a/an article. Handles English irregulars (person/people, knife/knives), -y to -ies, and invariable words (sheep, series). mode=plural|singular|article. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-grammar-count-preview.",
  params: {
    noun: { description: "Noun in singular or plural", example: "apple" },
    count: { description: "Number for the count string (mode=count, default 2)", example: "3" },
    mode: { description: "count (default) | plural | singular | article", example: "count" },
  },
  required: ["noun"],
  exampleQuery: { noun: "apple", count: "3" },
  outputSchema: {
    type: "object",
    properties: { singular: { type: "string" }, plural: { type: "string" }, "input": { "type": "string" }, "article": { "type": "string" }, "count_string": { "type": "string" }, "warnings": { "type": "array" }, "value": { "type": "string" } },
    required: ["singular", "plural"],
  },
  outputExample: {
      "input": "apple",
      "singular": "apple",
      "plural": "apples",
      "article": "an apple",
      "count_string": "3 apples",
      "warnings": [],
      "value": "3 apples"
    },
  validate(q) {
    const noun = String(q?.noun || "").trim();
    const count = parseInt(String(q?.count || "2"), 10);
    const mode = String(q?.mode || "count").toLowerCase();
    if (!noun) return { ok: false, error: "missing_noun" };
    if (noun.length > 100) return { ok: false, error: "too_long" };
    if (count < 0 || !isFinite(count) || String(count).length > 9) return { ok: false, error: "invalid_count", hint: "0 to 999999999" };
    if (!["count", "plural", "singular", "article"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "count | plural | singular | article" };
    return { ok: true, value: { noun, count, mode } };
  },
  async run(v) {
    const w = v.noun;
    const sing = singularize(w);
    const plur = pluralize(sing);
    const value = v.mode === "plural" ? plur : v.mode === "singular" ? sing : v.count === 1 ? sing : plur;
    const result = {
      input: w,
      singular: sing,
      plural: plur,
      article: article(sing) + " " + sing,
      count_string: v.count.toLocaleString("en-US") + " " + (v.count === 1 ? sing : plur),
      warnings: [],
    };
    result.value = v.mode === "count" ? result.count_string : value;
    if (w.toLowerCase() === sing && w.toLowerCase() === plur && !UNCHANGING.has(w.toLowerCase()) && !Object.values(IRREGULAR).includes(w.toLowerCase())) {
      result.warnings.push("noun looks invariable: singular and plural are the same");
    }
    return { ok: true, result };
  },
};
