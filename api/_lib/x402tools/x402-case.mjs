// x402-case: convert text between naming notations, offline.
// camelCase, PascalCase, snake_case, kebab-case, Title Case, UPPER
// and slug - all in one call. Agents generating identifiers, config
// keys or URLs need this constantly. Pure JS, no upstream.
// Send text=... URL-encoded (max 5000 chars). Charged $0.002 USDC
// on Base. Preview at /api/x402/x402-case-preview.

function words(text) {
  return String(text)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_\-.,;:\/\\|(){}\[\]"'`~!@#$%^&*+=<>?]+/)
    .map(w => w.trim())
    .filter(Boolean)
    .map(w => w.toLowerCase());
}
const cap = w => w.charAt(0).toUpperCase() + w.slice(1);

export const caseTool = {
  slug: "x402-case",
  path: "/api/x402/x402-case",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Case",
  tags: ["text", "naming", "conversion"],
  description:
    "Convert text between naming notations in one call, fully offline: camelCase, PascalCase, snake_case, kebab-case, Title Case, UPPER and slug. Send text=... URL-encoded (max 5000 chars). $0.002 USDC on Base. Preview at /api/x402/x402-case-preview.",
  params: { text: { description: "text to convert (URL-encoded)" } },
  required: ["text"],
  exampleQuery: { text: "user_account_total" },
  outputSchema: { type: "object", properties: { camel: { type: "string" }, snake: { type: "string" }, "pascal": { "type": "string" }, "kebab": { "type": "string" }, "title": { "type": "string" }, "upper": { "type": "string" }, "lower": { "type": "string" }, "slug": { "type": "string" }, "words": { "type": "number" } }, required: ["camel", "snake"] },
  outputExample: {
      "camel": "userAccountTotal",
      "pascal": "UserAccountTotal",
      "snake": "user_account_total",
      "kebab": "user-account-total",
      "title": "User Account Total",
      "upper": "USER ACCOUNT TOTAL",
      "lower": "user account total",
      "slug": "user-account-total",
      "words": 3
    },
  validate(q) {
    const text = String(q?.text ?? "").trim();
    if (!text) return { ok: false, error: "text_required" };
    if (text.length > 5000) return { ok: false, error: "text_too_long_max_5000" };
    return { ok: true, value: { text } };
  },
  async run(v) {
    const w = words(v.text);
    if (!w.length) return { ok: true, result: { camel: "", snake: "", pascal: "", kebab: "", title: "", upper: "", lower: "", slug: "", words: 0 } };
    return { ok: true, result: {
      camel: w.map((x, i) => i ? cap(x) : x).join(""),
      pascal: w.map(cap).join(""),
      snake: w.join("_"),
      kebab: w.join("-"),
      title: w.map(cap).join(" "),
      upper: w.join(" ").toUpperCase(),
      lower: w.join(" ").toLowerCase(),
      slug: w.join("-"),
      words: w.length,
    } };
  },
};
