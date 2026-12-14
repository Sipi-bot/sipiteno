// x402-strip-accents: remove diacritics from text, offline.
// Search keys, slugs and dedupe keys work better without accents:
// "café" and "cafe" should match, "Zoë" should become "Zoe". Send
// text= to get the accent-free form, built by decomposing each
// character and dropping combining marks. Non-Latin scripts pass
// through unchanged. Nothing is normalized against a dictionary.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-strip-accents-preview.

export const stripAccentsTool = {
  slug: "x402-strip-accents",
  path: "/api/x402/x402-strip-accents",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Strip Accents",
  tags: ["text", "dev"],
  description:
    "Remove diacritics from text, offline. text= returns the accent-free form: each character is decomposed and combining marks are dropped, so accented cafe and Zoe become plain cafe and Zoe. Non-Latin scripts pass through unchanged; the character count is returned so odd cases stand out. Useful for search keys, slugs and deduping records where accents break matching. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-strip-accents-preview.",
  params: {
    text: { description: "Text to strip", example: "café Zoë naïve" },
  },
  required: [],
  exampleQuery: { text: "café Zoë naïve" },
  outputSchema: { type: "object", properties: { result: { type: "string" }, chars: { type: "number" } }, required: ["result", "chars"] },
  outputExample: {
      "result": "cafe Zoe naive",
      "chars": 14
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const out = v.text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return { ok: true, result: { result: out, chars: out.length } };
  },
};
