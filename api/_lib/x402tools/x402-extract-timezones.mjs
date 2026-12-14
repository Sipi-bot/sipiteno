// x402-extract-timezones: pull IANA timezone names out of text, offline.
// Scheduling tools, logs and config dumps mention zones like
// Europe/Kyiv, America/New_York or UTC. Send text= to get each
// IANA-shaped timezone found, deduplicated, with first-seen
// position, normalized to its canonical casing (letters after
// slashes capitalized, known special cases fixed) and a utc flag
// on UTC/GMT aliases. Shape-validated: each segment needs letters,
// so random paths and versions are ignored. No tz database
// lookups, no network. Deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-timezones-preview.

export const extractTimezonesTool = {
  slug: "x402-extract-timezones",
  path: "/api/x402/x402-extract-timezones",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract Timezones",
  tags: ["text", "data"],
  description:
    "Pull IANA timezone names out of text, offline. Scheduling tools, logs and configs mention zones like Europe/Kyiv, America/New_York or UTC. text= returns each IANA-shaped timezone found, deduplicated, with first-seen position, normalized to canonical casing and a utc flag on UTC/GMT. Path-like strings with version segments (api/v1/users) and GMT offsets (GMT-5) are ignored. No tz database lookups, no network. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-timezones-preview.",
  params: {
    text: { description: "Text to scan", example: "cron runs at europe/kyiv 09:00, fallback UTC" },
  },
  required: [],
  exampleQuery: { text: "cron runs at europe/kyiv 09:00, fallback UTC" },
  outputSchema: { type: "object", properties: { timezones: { type: "array" }, count: { type: "number" } }, required: ["timezones", "count"] },
  outputExample: {
      "timezones": [
        {
          "tz": "Europe/Kyiv",
          "raw": "europe/kyiv",
          "first_at": 13
        },
        {
          "tz": "UTC",
          "raw": "UTC",
          "first_at": 41,
          "utc": true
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
    const seg = "[A-Za-z][A-Za-z0-9+_-]*";
    const re = new RegExp(`\\b(?:${seg}(?:/${seg}){1,2}|UTC|GMT(?![-+]\\d))\\b`, "g");
    const isVersion = (part) => /^v\d+$/i.test(part);
    const canonical = (tz) =>
      tz
        .split("/")
        .map((part) =>
          part
            .split(/[_-]/)
            .map((w) => (w.length ? w[0].toUpperCase() + w.slice(1) : w))
            .join("_")
        )
        .join("/");
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      const upper = raw.toUpperCase();
      let tz;
      let utc = false;
      if (upper === "UTC" || upper === "GMT") {
        tz = upper;
        utc = true;
      } else {
        if (raw.split("/").some(isVersion)) continue;
        tz = canonical(raw);
      }
      const key = tz.toLowerCase();
      if (seen.has(key)) continue;
      seen.set(key, { tz, raw, first_at: m.index, ...(utc ? { utc: true } : {}) });
    }
    const timezones = [...seen.values()];
    return { ok: true, result: { timezones, count: timezones.length } };
  },
};
