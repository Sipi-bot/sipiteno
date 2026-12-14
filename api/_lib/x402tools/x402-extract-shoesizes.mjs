// x402-extract-shoesizes: pull shoe size mentions out of text,
// offline. Marketplace listings, returns sheets and fit guides
// carry shoe sizes like EU 42, US 10.5, UK 8 or size 43. Send
// text= to get each shoe size found, deduplicated, with first-seen
// position, the raw form, the detected sizing system and an
// approximate EU equivalent (men's scale; labeled approximate).
// A size context word must sit nearby, so plain numbers stay out.
// No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-shoesizes-preview.

export const extractShoesizesTool = {
  slug: "x402-extract-shoesizes",
  path: "/api/x402/x402-extract-shoesizes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Shoe Sizes",
  tags: ["text", "data"],
  description:
    "Pull shoe size mentions out of text, offline. Marketplace listings, returns sheets and fit guides carry shoe sizes like EU 42, US 10.5, UK 8 or size 43. text= returns each shoe size found, deduplicated, with first-seen position, the raw form, the detected sizing system and an approximate men's EU equivalent. A size context word must sit nearby, so plain numbers stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-shoesizes-preview.",
  params: {
    text: { description: "Text to scan", example: "sneakers size 42 EU, US 10.5, UK 8" },
  },
  required: [],
  exampleQuery: { text: "shoes size 42 EU" },
  outputSchema: { type: "object", properties: { shoesizes: { type: "array" }, count: { type: "number" } }, required: ["shoesizes", "count"] },
  outputExample: {
      "shoesizes": [
        {
          "raw": "size 42",
          "system": "EU",
          "value": 42,
          "eu_equivalent": 42,
          "approximate": false,
          "first_at": 6
        }
      ],
      "count": 1
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    // men's approximations (widely used charts)
    const usToEu = (us) => Math.round((us + 33.5) * 2) / 2;
    const ukToEu = (uk) => Math.round((uk + 34) * 2) / 2;
    const seen = new Set();
    const shoesizes = [];
    const push = (raw, system, value, eu, at) => {
      const key = `${system}:${value}`;
      if (seen.has(key)) return;
      seen.add(key);
      shoesizes.push({ raw, system, value, eu_equivalent: eu, approximate: system !== "EU", first_at: at });
    };
    for (const m of v.text.matchAll(/\b(EU|US|UK)\s?(\d{1,2})(?:[.,](\d))?|\b(?:size|shoe size)\s?(EU|US|UK)?\s?(\d{2})(?:[.,](\d))?/gi)) {
      const raw = m[0].trim();
      const at = m.index;
      const ctx = v.text.slice(Math.max(0, at - 40), at + raw.length + 30);
      if (!/size|shoe|sneaker|boot|footwear|gr\u00f6\u00dfe/i.test(ctx)) continue;
      const sys = (m[1] || m[4] || "EU").toUpperCase();
      const val = parseFloat(`${m[2] || m[5]}${(m[3] || m[6]) ? "." + (m[3] || m[6]) : ""}`);
      if (sys === "EU" && val >= 33 && val <= 50) push(raw, "EU", val, val, at);
      else if (sys === "US" && val >= 5 && val <= 16) push(raw, "US", val, usToEu(val), at);
      else if (sys === "UK" && val >= 4 && val <= 15) push(raw, "UK", val, ukToEu(val), at);
    }
    shoesizes.sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { shoesizes, count: shoesizes.length } };
  },
};
