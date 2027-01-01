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
  async run(v, { fetch: fetchImpl } = {}) {
    const doFetch = fetchImpl || fetch;
    // MyMemory anonymous quota is per source IP. Production returned provider_http_429
    // on 2027-01-01. de= is the documented contact that raises the anonymous quota.
    // Retry once on 429/5xx/network error. Failures stay ok:false so settlement is skipped.
    const contact = "sales@sipiteno.com";
    const url = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(v.text) + "&langpair=" + v.langpair + "&de=" + encodeURIComponent(contact);
    let raw;
    let lastStatus = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await doFetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
        lastStatus = res.status;
        if (res.status === 429 || res.status >= 500) {
          if (attempt === 0) { await new Promise(r => setTimeout(r, 400)); continue; }
          return { ok: false, status: 502, error: "provider_http_" + res.status, note: "no payment was taken" };
        }
        if (!res.ok) return { ok: false, status: 502, error: "provider_http_" + res.status, note: "no payment was taken" };
        raw = await res.json();
        break;
      } catch (e) {
        if (attempt === 0) { await new Promise(r => setTimeout(r, 400)); continue; }
        return { ok: false, status: 502, error: "provider_unreachable", note: "no payment was taken" };
      }
    }
    if (!raw) return { ok: false, status: 502, error: "provider_http_" + (lastStatus || 502), note: "no payment was taken" };
    if (raw.quotaFinished === true) return { ok: false, status: 502, error: "provider_quota", note: "no payment was taken" };
    if (Number(raw.responseStatus) !== 200 || !raw.responseData || !raw.responseData.translatedText) return { ok: false, status: 502, error: "provider_error", details: String(raw.responseDetails || "provider_error").slice(0, 80), note: "no payment was taken" };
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
