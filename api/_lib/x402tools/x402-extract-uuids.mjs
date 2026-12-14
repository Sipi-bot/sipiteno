// x402-extract-uuids: pull UUID identifiers out of text, offline.
// Logs, traces and tickets carry ids like 550e8400-e29b-41d4-
// a716-446655440000, sometimes braced {…} or as uuid:… URN. Send
// text= to get each UUID found, deduplicated, with first-seen
// position, the canonical lowercase form, the raw form as written
// (braces or URN prefix kept visible) and a version number when
// the text encodes one (RFC 4122 versions 1-8, plus "e" for the
// etid range). Malformed groups are skipped, so near-UUIDs stay
// out. No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-uuids-preview.

export const extractUuidsTool = {
  slug: "x402-extract-uuids",
  path: "/api/x402/x402-extract-uuids",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract UUIDs",
  tags: ["text", "dev"],
  description:
    "Pull UUID identifiers out of text, offline. Logs, traces and tickets carry ids like 550e8400-e29b-41d4-a716-446655440000, sometimes braced or as uuid: URN. text= returns each UUID found, deduplicated, with first-seen position, the canonical lowercase form, the raw form as written and a version number when the text encodes one (RFC 4122 versions 1-8, e for etid). Malformed groups are skipped. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-uuids-preview.",
  params: {
    text: { description: "Text to scan", example: "trace 550e8400-e29b-41d4-a716-446655440000 and {6fa459ea-ee8a-3ca4-894e-db77e160355e}" },
  },
  required: [],
  exampleQuery: { text: "trace 550e8400-e29b-41d4-a716-446655440000" },
  outputSchema: { type: "object", properties: { uuids: { type: "array" }, count: { type: "number" } }, required: ["uuids", "count"] },
  outputExample: {
      "uuids": [
        {
          "uuid": "550e8400-e29b-41d4-a716-446655440000",
          "raw": "550e8400-e29b-41d4-a716-446655440000",
          "first_at": 6,
          "version": 4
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
    const HEX = "[0-9a-fA-F]";
    const re = new RegExp(`([{])?(?:uuid:)?(${HEX}{8}-${HEX}{4}-${HEX}{4}-${HEX}{4}-${HEX}{12})(})?`, "g");
    for (const m of v.text.matchAll(re)) {
      const canonical = m[2].toLowerCase();
      const raw = m[0];
      if (raw.startsWith("uuid:") && m[1]) continue;
      if (m[1] && !m[0].endsWith("}")) continue;
      if (!m[1] && m[0].endsWith("}")) continue;
      const key = canonical;
      if (seen.has(key)) continue;
      const verCh = canonical[14];
      const item = { uuid: canonical, raw, first_at: m.index };
      if (/[1-8e]/.test(verCh)) {
        item.version = verCh === "e" ? "e" : Number(verCh);
      }
      seen.set(key, item);
    }
    const uuids = [...seen.values()];
    return { ok: true, result: { uuids, count: uuids.length } };
  },
};
