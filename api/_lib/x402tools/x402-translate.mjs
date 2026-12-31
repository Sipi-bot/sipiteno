// x402-translate: machine translation via the MyMemory
// memory-Crowd API, keyless. Agents hit "translate" demand
// constantly and most x402 offerings stop at utilities. We
// translate text up to 500 chars per call between any two of
// ~100 language pairs (ISO codes, e.g. en|uk, de|pl), with
// quality score and match source. Charged $0.002 USDC on
// Base. Preview at /api/x402/x402-translate-preview.

export const translateTool = {
  slug: "x402-translate",
  path: "/api/x402/x402-translate",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Translate",
  tags: ["i18n", "text", "nlp"],
  description:
    "Translate text between ~100 language pairs via the MyMemory API, keyless: send text= and langpair=en|uk (ISO 639-1 codes). Returns translation, quality score and match source. Up to 500 chars per call. $0.002 USDC on Base. Preview at /api/x402/x402-translate-preview.",
  params: {
    text: { description: "text to translate, max 500 chars" },
    langpair: { description: "source|target ISO codes, e.g. en|uk" },
  },
  required: ["text", "langpair"],
  exampleQuery: { text: "hello world", langpair: "en|uk" },
  outputSchema: { type: "object", properties: { translated: { type: "string" }, "quality": { "type": "number" }, "match_source": { "type": "string" }, "langpair": { "type": "string" } }, required: ["translated"] },
  outputExample: {
      "translated": "Привіт, світе",
      "quality": 99,
      "match_source": "en-GB",
      "langpair": "en|uk"
    },
  validate(q) {
    const text = String(q?.text ?? "").trim();
    const lp = String(q?.langpair ?? "").trim().toLowerCase();
    if (!text) return { ok: false, error: "empty_text" };
    if (text.length > 500) return { ok: false, error: "too_long", hint: "max 500 chars per call" };
    if (!/^[a-z]{2}(-[a-z]{2})?\|[a-z]{2}(-[a-z]{2})?$/.test(lp)) return { ok: false, error: "bad_langpair", hint: "use en|uk format" };
    return { ok: true, value: { text, langpair: lp } };
  },
  async run(v) {
    let raw;
    try {
      const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(v.text)}&langpair=${v.langpair}`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { ok: false, status: 502, error: "provider_http_" + res.status };
      raw = await res.json();
    } catch (e) { return { ok: false, status: 502, error: "provider_unreachable" }; }
    if (raw.responseStatus !== 200 || !raw.responseData) return { ok: false, status: 502, error: "provider_error", details: String(raw.responseDetails || "provider_error").slice(0, 80) };
    return {
      ok: true,
      result: {
        translated: raw.responseData.translatedText,
        quality: raw.responseData.match ? Math.round(Number(raw.responseData.match) * 100) : null,
        match_source: (raw.matches || [])[0]?.source || null,
        langpair: v.langpair,
      },
    };
  },
};
