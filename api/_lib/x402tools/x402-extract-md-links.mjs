// x402-extract-md-links: pull markdown links and images out of text, offline.
// Agent pipelines, docs and READMEs are full of markdown links
// [text](url) and images ![alt](src). Send text= to get each
// target found, deduplicated by URL, with first-seen position,
// the link text, the raw URL and an image flag. Nested brackets
// and empty links are skipped, so broken syntax stays out. No
// fetching, no network. Deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-md-links-preview.

export const extractMdLinksTool = {
  slug: "x402-extract-md-links",
  path: "/api/x402/x402-extract-md-links",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract MD Links",
  tags: ["text", "dev"],
  description:
    "Pull markdown links and images out of text, offline. Agent pipelines, docs and READMEs are full of links [text](url) and images ![alt](src). text= returns each target found, deduplicated by URL, with first-seen position, the link text, the raw URL and an image flag. Nested brackets and empty links are skipped, so broken syntax stays out. No fetching, no network. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-md-links-preview.",
  params: {
    text: { description: "Text to scan", example: "see [docs](https://x.com/a) and ![logo](/img.png)" },
  },
  required: [],
  exampleQuery: { text: "see [docs](https://x.com/a) and ![logo](/img.png)" },
  outputSchema: { type: "object", properties: { links: { type: "array" }, count: { type: "number" } }, required: ["links", "count"] },
  outputExample: {
      "links": [
        {
          "text": "docs",
          "url": "https://x.com/a",
          "first_at": 4
        },
        {
          "text": "logo",
          "url": "/img.png",
          "first_at": 32,
          "image": true
        }
      ],
      "count": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const seen = new Map();
    const re = /(!?)\[([^\[\]]*)\]\(([^()\s]+)(?:\s+"[^"]*")?\)/g;
    const unclosedBefore = (text, index) => {
      const lineStart = text.lastIndexOf("\n", index) + 1;
      let depth = 0;
      for (let i = lineStart; i < index; i++) {
        if (text[i] === "[") depth++;
        else if (text[i] === "]") depth = Math.max(0, depth - 1);
      }
      return depth > 0;
    };
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      if (unclosedBefore(v.text, m.index)) continue;
      const url = m[3];
      const text = m[2];
      const isImage = m[1] === "!";
      if (!url || (!text && !isImage)) continue;
      if (seen.has(url)) continue;
      seen.set(url, { text: text || "", url, first_at: m.index, ...(isImage ? { image: true } : {}) });
    }
    const links = [...seen.values()];
    return { ok: true, result: { links, count: links.length } };
  },
};
