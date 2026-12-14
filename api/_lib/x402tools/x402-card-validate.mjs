// x402-card-validate: Luhn check + brand detection, offline and private.
// Agents handle card-like identifiers: testing payment forms, validating
// test cards in fixtures, sanity-checking before a checkout handoff. Send
// a card number and I return: Luhn checksum pass/fail, brand (Visa,
// Mastercard, Amex, Discover, JCB, Diners Club, Maestro, UnionPay),
// expected length and CVV size, and a masked echo (first digit + last 4
// only). The full number is never echoed, stored, or logged. This checks
// structure only: it is NOT a payment authorization or live verification.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-card-validate-preview.

function luhn(num) {
  let sum = 0;
  let dbl = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = num.charCodeAt(i) - 48;
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function detectBrand(n) {
  if (/^4\d{3}(\d{3})?(\d{5})?(\d{3})?$|^4\d{15}$|^4\d{12,19}$/.test(n) && n.startsWith("4")) return "visa";
  if (/^(5[1-5]\d{2}|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)\d{12}$/.test(n)) return "mastercard";
  if (/^3[47]\d{13}$/.test(n)) return "amex";
  if (/^6(011|5\d{2}|4[4-9]\d{1}|022[1-9]|0[3-9]\d{2}|5\d{2})\d{10,16}$/.test(n)) return "discover";
  if (/^35(2[89]|[3-8]\d)\d{12,16}$/.test(n)) return "jcb";
  if (/^3(0[0-5]|[68]\d)\d{11,14}$/.test(n)) return "diners_club";
  if (/^(5018|5020|5038|5893|6304|6759|6761|6762|6763)\d{8,15}$/.test(n)) return "maestro";
  if (/^62\d{14,17}$/.test(n)) return "unionpay";
  return "unknown";
}

const BRAND_SPECS = {
  visa: { lengths: [13, 16, 19], cvv: 3 },
  mastercard: { lengths: [16], cvv: 3 },
  amex: { lengths: [15], cvv: 4 },
  discover: { lengths: [16, 17, 18, 19], cvv: 3 },
  jcb: { lengths: [16, 17, 18, 19], cvv: 3 },
  diners_club: { lengths: [14, 16, 19], cvv: 3 },
  maestro: { lengths: [12, 13, 14, 15, 16, 17, 18, 19], cvv: 3 },
  unionpay: { lengths: [16, 17, 18, 19], cvv: 3 },
};

export const cardValidateTool = {
  slug: "x402-card-validate",
  path: "/api/x402/x402-card-validate",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Card Validate",
  tags: ["payments", "validation", "dev", "security"],
  description:
    "Validate a card number offline: Luhn checksum, brand detection (Visa, Mastercard, Amex, Discover, JCB, Diners Club, Maestro, UnionPay), expected length and CVV size. Privacy-first: echoes only a mask (first digit + last 4). Structure check only, NOT a payment authorization. For test fixtures and checkout handoffs. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-card-validate-preview.",
  params: {
    number: { description: "Card number, spaces and dashes allowed", example: "4111 1111 1111 1111" },
  },
  required: ["number"],
  exampleQuery: { number: "4111111111111111" },
  outputSchema: {
    type: "object",
    properties: { luhn: { type: "boolean" }, brand: { type: "string" }, "masked": { "type": "string" }, "digits": { "type": "number" }, "length_ok": { "type": "boolean" }, "warnings": { "type": "array" }, "cvv_digits": { "type": "number" } },
    required: ["luhn", "brand"],
  },
  outputExample: {
      "masked": "4***********1111",
      "luhn": true,
      "brand": "visa",
      "digits": 16,
      "length_ok": true,
      "warnings": [
        "structure check only, not a payment authorization"
      ],
      "cvv_digits": 3
    },
  validate(q) {
    const raw = String(q?.number || "").trim();
    const num = raw.replace(/[\s-]/g, "");
    if (!num) return { ok: false, error: "missing_number" };
    if (!/^\d{12,19}$/.test(num)) return { ok: false, error: "invalid_format", hint: "12 to 19 digits; spaces and dashes allowed" };
    return { ok: true, value: { num } };
  },
  async run(v) {
    const brand = detectBrand(v.num);
    const spec = BRAND_SPECS[brand];
    const masked = v.num[0] + "*".repeat(Math.max(v.num.length - 5, 0)) + v.num.slice(-4);
    const result = {
      masked,
      luhn: luhn(v.num),
      brand,
      digits: v.num.length,
      length_ok: spec ? spec.lengths.includes(v.num.length) : v.num.length >= 12,
      warnings: ["structure check only, not a payment authorization"],
    };
    if (spec) result.cvv_digits = spec.cvv;
    if (!result.luhn) result.warnings.push("Luhn checksum failed: not a structurally valid card number");
    return { ok: true, result };
  },
};
