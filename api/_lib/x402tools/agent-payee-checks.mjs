// Agent Payee Checks: $0.02 per payee, reusing bundle-payee-clearance internals.
// Input: single payee {name, iban?, vat_number?, country?, bic?, eori?, type?}
// or batch {payees: [...]} capped at 10, price scales per payee in the handler.
// Fail closed: runPayeeClearance returns REVIEW or BLOCK on unavailable critical
// checks, never APPROVED. Missing IBAN or VAT also returns REVIEW, not APPROVED.
import { runPayeeClearance } from "./bundle-payee-clearance.mjs";

export const PAYEE_BATCH_CAP = 10;

function cleanPayee(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const name = String(raw.name || "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 120) return null;
  return {
    name,
    iban: raw.iban ? String(raw.iban).trim() : "",
    vat: raw.vat_number || raw.vat ? String(raw.vat_number || raw.vat).trim() : null,
    bic: raw.bic ? String(raw.bic).trim() : null,
    eori: raw.eori ? String(raw.eori).trim() : null,
    country: raw.country ? String(raw.country).trim().toUpperCase().slice(0, 2) : null,
    type: raw.type ? String(raw.type).toLowerCase() : "any",
  };
}

export const agentPayeeChecksTool = {
  slug: "agent-payee-checks",
  path: "/api/x402/agent-payee-checks",
  method: "POST",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Agent Payee Checks",
  tags: ["payee", "vat", "iban", "sanctions", "compliance", "agent-payments"],
  description:
    "Screen a payee before an agent pays: EU VAT (VIES), IBAN/BIC format and checksum, OFAC sanctions name screen, optional EORI. Returns APPROVED, REVIEW, or BLOCK per payee plus a receipt hash. $0.02 USDC per payee, batch up to 10 payees with price scaling per payee. Fail-closed: a timed-out or unavailable critical check returns REVIEW or BLOCK, never APPROVED.",
  params: {
    name: { description: "Payee legal name to screen against OFAC, e.g. Example GmbH" },
    iban: { description: "Optional payee IBAN, e.g. DE89370400440532013000. Without IBAN the verdict is REVIEW." },
    vat_number: { description: "Optional EU VAT number with country prefix, e.g. DE811128135" },
    country: { description: "Optional ISO country code, e.g. DE" },
    bic: { description: "Optional BIC/SWIFT, e.g. COBADEFFXXX" },
    eori: { description: "Optional EU EORI number" },
    payees: { type: "array", description: "Optional batch array of payee objects, cap 10, $0.02 per payee" },
  },
  required: ["name"],
  exampleQuery: { name: "Google Ireland Limited", iban: "IE29AIBK93115212345678", vat_number: "IE6388047V", country: "IE" },
  outputSchema: {
    type: "object",
    properties: {
      payees: { type: "array" },
      count: { type: "number" },
      price_usdc: { type: "number" },
      checked_at: { type: "string" },
    },
    required: ["payees", "count", "checked_at"],
  },
  outputExample: {
    count: 1,
    price_usdc: 0.02,
    checked_at: "2026-12-26T12:00:00.000Z",
    payees: [{ decision: "REVIEW", reasons: ["vat_not_provided"], name: "Example GmbH", receipt: { alg: "sha256", hash: "0".repeat(64) } }],
  },
  validate(q) {
    const hint = "POST {name, iban, vat_number} or {payees:[{name, iban, vat_number}]} cap 10";
    if (q && Array.isArray(q.payees)) {
      if (q.payees.length < 1 || q.payees.length > PAYEE_BATCH_CAP) {
        return { ok: false, error: "invalid_batch", hint };
      }
      const payees = q.payees.map(cleanPayee);
      if (payees.some((p) => !p)) return { ok: false, error: "invalid_payee", hint };
      return { ok: true, value: { payees } };
    }
    const single = cleanPayee(q || {});
    if (!single) return { ok: false, error: "invalid_name", hint };
    return { ok: true, value: { payees: [single] } };
  },
  async run(value, deps) {
    const results = [];
    for (const payee of value.payees) {
      const r = await runPayeeClearance(payee, deps);
      results.push({ ...r, country: payee.country });
    }
    return {
      ok: true,
      result: {
        count: results.length,
        price_usdc: Number((0.02 * results.length).toFixed(2)),
        checked_at: new Date().toISOString(),
        payees: results,
        note: "APPROVED requires a completed sanctions screen with no potential match, a valid IBAN, and a valid VAT number. Unavailable critical checks return REVIEW or BLOCK, never APPROVED.",
      },
    };
  },
};
