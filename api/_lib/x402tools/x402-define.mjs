// x402-define: dictionary definitions from English Wiktionary,
// keyless. Agents writing copy, grading essays or parsing
// documents need word meanings without scraping HTML. We
// return part of speech, plain-text definitions (wiki markup
// stripped), examples and IPA pronunciation for a word across
// its English senses. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-define-preview.

const cleanWiki = (s) =>
  String(s || "")
    .replace(/<[^>]+>/g, "")
    .replace(/\[\[([^|\]]*\|)?([^\]]*)\]\]/g, "$2")
    .replace(/'+'/g, "")
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const defineTool = {
  slug: "x402-define",
  path: "/api/x402/x402-define",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Define",
  tags: ["dictionary", "text", "nlp"],
  description:
    "Dictionary definitions from English Wiktionary, keyless: part of speech, plain-text definitions, examples and IPA pronunciation. Send word=serendipity. Up to 6 senses per part of speech, wiki markup cleaned. For copywriting, essay grading and document parsing. $0.002 USDC on Base. Preview at /api/x402/x402-define-preview.",
  params: {
    word: { description: "English word to define" },
  },
  required: ["word"],
  exampleQuery: { word: "serendipity" },
  outputSchema: { type: "object", properties: { word: { type: "string" }, "found": { "type": "boolean" }, "pronunciation": { "type": ["string", "null"] }, "sense_count": { "type": "number" }, "senses": { "type": "array" } }, required: ["word"] },
  outputExample: {
      "word": "serendipity",
      "found": true,
      "pronunciation": null,
      "sense_count": 3,
      "senses": [
        {
          "part_of_speech": "Noun",
          "language": "English",
          "definitions": [
            {
              "definition": "The phenomenon of making an unplanned, fortunate discovery through a combination of unexpected circumstances and insightful recognition.",
              "example": null
            },
            {
              "definition": "An unsought, unintended or unexpected, but fortunate, discovery or learning experience that occurs by accident.",
              "example": null
            },
            {
              "definition": "The occurrence and development of events by chance in a happy or beneficial way.",
              "example": null
            }
          ]
        }
      ]
    },
  validate(q) {
    const w = String(q?.word ?? "").trim().toLowerCase();
    if (!/^[a-z][a-z'-]{0,39}$/.test(w)) return { ok: false, error: "bad_word", hint: "single English word" };
    return { ok: true, value: { word: w } };
  },
  async run(v) {
    let raw;
    try {
      const res = await fetch(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(v.word)}`, { headers: { "User-Agent": "SipiBot/1.0 (https://sipiteno.com; sales@sipiteno.com)", Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
      if (res.status === 404) return { ok: true, result: { word: v.word, found: false } };
      if (!res.ok) return { ok: true, result: { word: v.word, error: "wiktionary_http_" + res.status } };
      raw = await res.json();
    } catch (e) { return { ok: true, result: { word: v.word, error: "wiktionary_unreachable" } }; }
    const entries = raw.en || [];
    const senses = [];
    for (const entry of entries.slice(0, 4)) {
      const defs = (entry.definitions || []).slice(0, 6).map((d) => {
        const text = cleanWiki(d.definition);
        return { definition: text, example: cleanWiki(d.examples?.[0]) || null };
      }).filter((d) => d.definition);
      if (!defs.length) continue;
      senses.push({ part_of_speech: entry.partOfSpeech || null, language: entry.language || "English", definitions: defs });
    }
    const ipa = entries.map((e) => e.ipa).filter(Boolean);
    return {
      ok: true,
      result: {
        word: v.word,
        found: senses.length > 0,
        pronunciation: ipa.length ? ipa.slice(0, 2) : null,
        sense_count: senses.reduce((a, s) => a + s.definitions.length, 0),
        senses,
      },
    };
  },
};
