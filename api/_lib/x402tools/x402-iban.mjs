// x402-iban: validate and format IBANs, offline.
// Fintech and invoicing agents need reliable IBAN checks without
// an upstream API. MOD-97-10 checksum (ISO 13616), country length
// table for 80+ countries, pretty grouping. Pure JS, no network.
// Send iban=... URL-encoded. $0.002 USDC on Base.
// Preview at /api/x402/x402-iban-preview.

const LEN = { AL:8, AD:24, AT:20, AZ:28, BH:22, BY:28, BE:16, BA:20, BR:29, BG:22, CR:22, HR:21, CY:28, CZ:24, DK:18, DO:28, TL:23, EG:29, SV:28, EE:20, FO:18, FI:18, FR:27, GE:22, DE:22, GI:23, GR:27, GL:18, GT:28, HU:28, IS:26, IE:22, IL:23, IM:22, IN:27, IQ:23, IT:27, JO:30, KZ:20, KW:30, LV:21, LB:28, LI:21, LT:20, LU:20, MK:19, MT:31, MR:27, MU:30, MC:27, MD:24, ME:22, NL:18, NC:27, NO:15, OM:23, PK:24, PS:29, PL:28, PT:25, QA:29, RO:24, SM:27, SA:24, RS:22, SC:31, SK:24, SI:19, ES:24, SE:24, CH:21, TN:24, TR:26, UA:29, AE:23, GB:22, VA:22, VG:24, XK:20 };

function mod97(iban) {
  const re = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of re) {
    const v = ch >= "A" && ch <= "Z" ? ch.charCodeAt(0) - 55 : Number(ch);
    if (Number.isNaN(v)) return -1;
    rem = (rem * (v < 10 ? 10 : 100) + v) % 97;
  }
  return rem;
}

export const ibanTool = {
  slug: "x402-iban",
  path: "/api/x402/x402-iban",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno IBAN",
  tags: ["iban", "banking", "validation"],
  description:
    "Validate and format IBANs, fully offline: MOD-97 checksum (ISO 13616), length check against an 80-country table, country extraction, pretty grouping. Send iban=... URL-encoded. $0.002 USDC on Base. Preview at /api/x402/x402-iban-preview.",
  params: { iban: { description: "IBAN in any format (spaces ok)" } },
  required: ["iban"],
  exampleQuery: { iban: "DE89 3704 0044 0532 0130 00" },
  outputSchema: { type: "object", properties: { valid: { type: "boolean" }, country: { type: "string" }, "country_supported": { "type": "boolean" }, "expected_length": { "type": "number" }, "actual_length": { "type": "number" }, "checksum_ok": { "type": "boolean" }, "compact": { "type": "string" }, "formatted": { "type": "string" }, "note": { "type": ["string", "null"] } }, required: ["valid", "country"] },
  outputExample: {
      "valid": true,
      "country": "DE",
      "country_supported": true,
      "expected_length": 22,
      "actual_length": 22,
      "checksum_ok": true,
      "compact": "DE89370400440532013000",
      "formatted": "DE89 3704 0044 0532 0130 00",
      "note": null
    },
  validate(q) {
    const raw = String(q?.iban ?? "");
    const compact = raw.replace(/[\s-]/g, "").toUpperCase();
    if (!compact) return { ok: false, error: "iban_required" };
    if (compact.length > 34) return { ok: false, error: "iban_too_long_max_34" };
    return { ok: true, value: { compact, raw } };
  },
  async run(v) {
    const iban = v.compact;
    const cc = iban.slice(0, 2);
    const known = Object.prototype.hasOwnProperty.call(LEN, cc);
    const lenOk = known ? iban.length === LEN[cc] : null;
    const checksum = mod97(iban);
    const valid = known ? lenOk && checksum === 1 : checksum === 1 && iban.length >= 15;
    return { ok: true, result: {
      valid,
      country: known ? cc : (iban.length >= 2 ? cc : null),
      country_supported: known,
      expected_length: known ? LEN[cc] : null,
      actual_length: iban.length,
      checksum_ok: checksum === 1,
      compact: iban,
      formatted: iban.replace(/(.{4})/g, "$1 ").trim(),
      note: valid ? null : (!known ? "country not in length table; checksum rule only" : !lenOk ? `length mismatch, expected ${LEN[cc]}` : "checksum failed"),
    } };
  },
};
