// x402-email-validate: check an email address shape offline. Agents
// cleaning CRM imports, validating lead forms, or gating signups need
// a fast structural verdict before any network call. Send email= and
// get verdict valid/invalid with the exact reason, the normalized
// lowercase form, the domain, and common typo flags (double @,
// leading/trailing dots, consecutive dots, missing TLD).
// Deterministic, no network, no DNS lookups.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-email-validate-preview.

export const emailValidateTool = {
  slug: "x402-email-validate",
  path: "/api/x402/x402-email-validate",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Email Validator",
  tags: ["email", "developer", "crm"],
  description:
    "x402 email validator: check an email address shape offline. Send email= and get verdict valid or invalid with the exact reason, normalized lowercase form, domain, and typo flags (double @, consecutive dots, leading or trailing dot, missing TLD). Structural check only: no DNS, no network. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-email-validate-preview.",
  params: {
    email: { description: "Email address to validate", example: "Jane.Doe+news@Example.COM" },
  },
  required: ["email"],
  exampleQuery: { email: "Jane.Doe+news@Example.COM" },
  outputSchema: { type: "object", properties: { valid: { type: "boolean" }, reason: { type: "string" }, normalized: { type: "string" }, domain: { type: "string" }, flags: { type: "array" } }, required: ["valid", "reason", "normalized", "domain"] },
  outputExample: {
      "valid": true,
      "reason": "ok",
      "normalized": "jane.doe+news@example.com",
      "domain": "example.com",
      "flags": []
    },
  validate(q) {
    const email = String(q?.email ?? "").trim();
    if (!email) return { ok: false, error: "missing_email" };
    if (email.length > 254) return { ok: false, error: "too_long" };
    return { ok: true, value: { email } };
  },
  async run(v) {
    const email = v.email;
    const flags = [];
    if ((email.match(/@/g) || []).length > 1) flags.push("multiple_at");
    if (email.startsWith(".") || email.endsWith(".")) flags.push("edge_dot");
    if (email.includes("..")) flags.push("consecutive_dots");
    if (/\s/.test(email)) flags.push("whitespace");
    const at = email.lastIndexOf("@");
    if (at <= 0 || at === email.length - 1) {
      return { ok: true, result: { valid: false, reason: "missing_or_misplaced_at", normalized: email.toLowerCase(), domain: "", flags } };
    }
    const local = email.slice(0, at);
    const domain = email.slice(at + 1).toLowerCase();
    if (!/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) {
      return { ok: true, result: { valid: false, reason: "bad_local_chars", normalized: email.toLowerCase(), domain, flags } };
    }
    if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
      return { ok: true, result: { valid: false, reason: "bad_local_dots", normalized: email.toLowerCase(), domain, flags } };
    }
    if (local.length > 64) {
      return { ok: true, result: { valid: false, reason: "local_too_long", normalized: email.toLowerCase(), domain, flags } };
    }
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
      return { ok: true, result: { valid: false, reason: "bad_domain", normalized: email.toLowerCase(), domain, flags } };
    }
    const tld = domain.split(".").pop();
    if (!/^[a-z]{2,}$/.test(tld)) {
      return { ok: true, result: { valid: false, reason: "missing_or_bad_tld", normalized: email.toLowerCase(), domain, flags } };
    }
    if (domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) flags.push("consecutive_dots");
    return { ok: true, result: { valid: true, reason: "ok", normalized: email.toLowerCase(), domain, flags } };
  },
};
