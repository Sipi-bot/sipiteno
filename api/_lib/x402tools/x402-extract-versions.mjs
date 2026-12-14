// x402-extract-versions: pull version strings out of text, offline.
// Changelogs, package files and tickets carry versions like
// v1.2.3, 2.0.0-beta.1 or ">=1.0.0 <2.0.0". Send text= to get
// each version found, deduplicated, with first-seen position, its
// major.minor.patch parts, a prerelease tag when present and a
// range operator when one prefixes it (=, >=, <=, >, <, ~, ^).
// Loose 2-part versions (1.2) match too. Not-a-version words like
// "1.5 hours" stay out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-versions-preview.

export const extractVersionsTool = {
  slug: "x402-extract-versions",
  path: "/api/x402/x402-extract-versions",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Versions",
  tags: ["text", "dev"],
  description:
    "Pull version strings out of text, offline. Changelogs, package files and tickets carry versions like v1.2.3, 2.0.0-beta.1 or ranges like >=1.0.0. text= returns each version found, deduplicated, with position, major.minor.patch parts, a prerelease tag when present and a range operator when one prefixes it. Loose 2-part versions match; numbers with units like km or hours stay out. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-versions-preview.",
  params: {
    text: { description: "Text to scan", example: "upgraded to v2.1.0-beta.1, requires >=1.5.0" },
  },
  required: [],
  exampleQuery: { text: "upgraded to v2.1.0-beta.1" },
  outputSchema: { type: "object", properties: { versions: { type: "array" }, count: { type: "number" } }, required: ["versions", "count"] },
  outputExample: {
      "versions": [
        {
          "raw": "v2.1.0-beta.1",
          "major": 2,
          "minor": 1,
          "patch": 0,
          "prerelease": "beta.1",
          "build": null,
          "operator": null,
          "first_at": 11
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
    const seen = new Map();
    const re = /([=~<>]+|)\s?(v)?(\d+)\.(\d+)(?:\.(\d+))?(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?(?![.\d])/g;
    for (const m of v.text.matchAll(re)) {
      const major = parseInt(m[3], 10);
      const minor = parseInt(m[4], 10);
      const patch = m[5] !== undefined ? parseInt(m[5], 10) : null;
      const prerelease = m[6] ? m[6].slice(1) : null;
      const build = m[7] ? m[7].slice(1) : null;
      const operator = m[1] || null;
      const raw = m[0].trim();
      // guard: bare number+unit like "1.5 hours" or "3.2 km" is not a version
      if (patch === null) {
        const after = v.text.slice(m.index + m[0].length, m.index + m[0].length + 12).trimStart().toLowerCase();
        const UNITS = ["hours", "hour", "days", "day", "km", "miles", "meters", "kg", "minutes", "min", "weeks", "years", "dollars", "usd", "eur", "people", "items", "users", "degree", "percent"];
        if (UNITS.some((u) => after.startsWith(u) || after.startsWith(u + "s"))) continue;
      }
      const key = raw;
      if (seen.has(key)) continue;
      seen.set(key, { raw, major, minor, patch, prerelease, build, operator, first_at: m.index });
    }
    const versions = [...seen.values()].sort((a, b) => a.first_at - b.first_at);
    return { ok: true, result: { versions, count: versions.length } };
  },
};
