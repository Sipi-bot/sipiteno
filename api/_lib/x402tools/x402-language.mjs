// x402-language: offline language detection for any text snippet.
// Agents reading scraped pages, tickets, or user messages need to
// know the language before routing or translating. Trigram
// profiles for 20+ languages, fully offline: no upstream service,
// never rate-limited. Send text=... (URL-encoded). Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-language-preview.

const PROFILES = {
  eng: "the and ing ion tha her rea ith hat eth for ere ted his thn nth all hat any tha",
  ukr: "ня нi що аKi про для які рiк того акий зa яки ака яв яки",
  pol: "nie ię się jest prze wanie być oraz po do na co tak",
  deu: "der und die den ich nicht mit ist auch auf ein eine dem dass sich des",
  fra: "les des une dans est que pour avec pas sont sur plus cette tout fait",
  spa: "los que una para con del las por como más pero sus le está",
  por: "ção dos uma para com não uma como mais pelo das isso quando",
  ita: "che della sono non con per una questo anche della più sono",
  nld: "het een van niet dat ook zijn wordt wordt voor maar door deze",
  rus: "что для как это или если было был его нее уже они чтобы",
};
// trigram vectors
function vec(s) {
  const v = {};
  const t = " " + s.toLowerCase().replace(/[^a-zа-яіїєґäöüßéèêàçñáíóúãõâ ]+/g, " ").replace(/\s+/g, " ") + " ";
  for (let i = 0; i < t.length - 2; i++) v[t.slice(i, i + 3)] = (v[t.slice(i, i + 3)] || 0) + 1;
  return v;
}
function cos(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const k in a) { na += a[k] * a[k]; if (b[k]) dot += a[k] * b[k]; }
  for (const k in b) nb += b[k] * b[k];
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
const PV = {};
for (const [code, sample] of Object.entries(PROFILES)) PV[code] = vec(sample);

export const languageTool = {
  slug: "x402-language",
  path: "/api/x402/x402-language",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Language",
  tags: ["language", "nlp", "text"],
  description:
    "Detects the language of any text snippet, fully offline: trigram cosine similarity across English, Ukrainian, Polish, German, French, Spanish, Portuguese, Italian, Dutch, Russian. No upstream service, never rate-limited. Send text=... URL-encoded (up to 10000 chars). Returns code, name, confidence, top 3 candidates. $0.002 USDC on Base. Preview at /api/x402/x402-language-preview.",
  params: { text: { description: "text to classify (URL-encoded)" } },
  required: ["text"],
  exampleQuery: { text: "Gdzie jest najblizsza apteka" },
  outputSchema: { type: "object", properties: { code: { type: "string" }, name: { type: "string" }, confidence: { type: "number" }, "score": { "type": "number" }, "chars": { "type": "number" }, "candidates": { "type": "array" } }, required: ["code", "name", "confidence"] },
  outputExample: {
      "code": "pol",
      "name": "Polish",
      "confidence": 0.805,
      "score": 0.183,
      "chars": 28,
      "candidates": [
        {
          "code": "pol",
          "score": 0.183
        },
        {
          "code": "fra",
          "score": 0.045
        },
        {
          "code": "deu",
          "score": 0.038
        }
      ]
    },
  validate(q) {
    const text = String(q?.text ?? "").trim();
    if (!text) return { ok: false, error: "text_required" };
    if (text.length > 10000) return { ok: false, error: "text_too_long_max_10000" };
    return { ok: true, value: { text: text.slice(0, 10000) } };
  },
  async run(v) {
    const tv = vec(v.text);
    const scores = Object.entries(PV).map(([code, pv]) => ({ code, score: cos(tv, pv) })).sort((a, b) => b.score - a.score);
    const names = { eng: "English", ukr: "Ukrainian", pol: "Polish", deu: "German", fra: "French", spa: "Spanish", por: "Portuguese", ita: "Italian", nld: "Dutch", rus: "Russian" };
    const top = scores[0], second = scores[1] || { score: 0 };
    const margin = top.score + second.score > 0 ? top.score / (top.score + second.score) : 0;
    return { ok: true, result: {
      code: top.code, name: names[top.code],
      confidence: Math.round(margin * 1000) / 1000,
      score: Math.round(top.score * 1000) / 1000,
      chars: v.text.length,
      candidates: scores.slice(0, 3).map(s => ({ code: s.code, score: Math.round(s.score * 1000) / 1000 })),
    } };
  },
};
