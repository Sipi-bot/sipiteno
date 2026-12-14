// x402-slugify: turn any title or heading into a clean URL
// slug, offline. CMS entries, blog posts, file names and
// product pages need URL-safe slugs. Send text= to get the
// slug: accents folded to ASCII, lowercase, spaces to hyphens,
// punctuation dropped, duplicate hyphens collapsed. Optional
// max= to cut at a word boundary. Deterministic, no network.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-slugify-preview.

export const slugifyTool = {
  slug: "x402-slugify",
  path: "/api/x402/x402-slugify",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Slugify",
  tags: ["text", "web"],
  description:
    "Turn any title or heading into a clean URL slug, offline. CMS entries, blog posts, file names and product pages need URL-safe slugs. Send text= to get the slug: Cyrillic transliterated and accents folded to ASCII, lowercase, spaces to hyphens, punctuation dropped, duplicate hyphens collapsed. Optional max= to cut at a word boundary. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-slugify-preview.",
  params: {
    text: { description: "Title to slugify", example: "Caf\u00e9 Gr\u00fcnde: Best Coffee!" },
    max: { description: "Max slug length, cut at word boundary", example: "20" },
  },
  required: ["text"],
  exampleQuery: { text: "Caf\u00e9 Gr\u00fcnde: Best Coffee!" },
  outputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
  outputExample: {
      "slug": "cafe-grunde-best-coffee"
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 5000) return { ok: false, error: "too_long" };
    const max = q?.max !== undefined && q?.max !== "" ? Number(q.max) : null;
    if (max !== null && (!Number.isInteger(max) || max < 3 || max > 500)) return { ok: false, error: "bad_max" };
    return { ok: true, value: { text, max } };
  },
  async run(v) {
    const CYR = { "\u0430": "a", "\u0431": "b", "\u0432": "v", "\u0433": "h", "\u0491": "g", "\u0434": "d", "\u0435": "e", "\u0454": "ie", "\u0436": "zh", "\u0437": "z", "\u0438": "y", "\u0456": "i", "\u0457": "ji", "\u0439": "i", "\u043a": "k", "\u043b": "l", "\u043c": "m", "\u043d": "n", "\u043e": "o", "\u043f": "p", "\u0440": "r", "\u0441": "s", "\u0442": "t", "\u0443": "u", "\u0444": "f", "\u0445": "kh", "\u0446": "ts", "\u0447": "ch", "\u0448": "sh", "\u0449": "shch", "\u044a": "", "\u044b": "y", "\u044d": "e", "\u044e": "iu", "\u044f": "ia", "\u044c": "", "\u0451": "e", "\u044a": "" };
    const FOLD = { "\u00e0": "a", "\u00e1": "a", "\u00e2": "a", "\u00e3": "a", "\u00e4": "a", "\u00e5": "a", "\u00e6": "ae", "\u00e7": "c", "\u00e8": "e", "\u00e9": "e", "\u00ea": "e", "\u00eb": "e", "\u00ec": "i", "\u00ed": "i", "\u00ee": "i", "\u00ef": "i", "\u00f1": "n", "\u00f2": "o", "\u00f3": "o", "\u00f4": "o", "\u00f5": "o", "\u00f6": "o", "\u00f8": "o", "\u00f9": "u", "\u00fa": "u", "\u00fb": "u", "\u00fc": "u", "\u00fd": "y", "\u00df": "ss" };
    let s = v.text.toLowerCase();
    s = [...s].map((ch) => FOLD[ch] ?? CYR[ch] ?? ch).join("");
    s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    s = s.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
    if (!s) return { ok: true, result: { slug: "" } };
    const max = v.max;
    if (max && s.length > max) {
      const cut = s.slice(0, max + 1);
      const lastHyphen = cut.lastIndexOf("-");
      s = lastHyphen > 0 ? s.slice(0, lastHyphen) : s.slice(0, max);
    }
    return { ok: true, result: { slug: s } };
  },
};
