// EU VAT Check: validates an EU VAT number against the European Commission VIES service.
import { fetchJson } from "./common.mjs";

const VIES = "https://ec.europa.eu/taxation_customs/vies/rest-api/ms";
const CC = new Set("AT BE BG CY CZ DE DK EE EL ES FI FR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK XI".split(" "));
// loose per-country shape check (VIES is the authority)
const SHAPE = { AT: /^U\d{8}$/, BE: /^[01]\d{9}$/, BG: /^\d{9,10}$/, CY: /^\d{8}[A-Z]$/, CZ: /^\d{8,10}$/, DE: /^\d{9}$/, DK: /^\d{8}$/, EE: /^\d{9}$/, EL: /^\d{9}$/, ES: /^[A-Z0-9]\d{7}[A-Z0-9]$/, FI: /^\d{8}$/, FR: /^[A-Z0-9]{2}\d{9}$/, HR: /^\d{11}$/, HU: /^\d{8}$/, IE: /^[0-9][A-Z0-9+*][0-9]{5}[A-Z]{1,2}$/, IT: /^\d{11}$/, LT: /^(\d{9}|\d{12})$/, LU: /^\d{8}$/, LV: /^\d{11}$/, MT: /^\d{8}$/, NL: /^\d{9}B\d{2}$/, PL: /^\d{10}$/, PT: /^\d{9}$/, RO: /^\d{2,10}$/, SE: /^\d{12}$/, SI: /^\d{8}$/, SK: /^\d{10}$/, XI: /^(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/ };
export function parseVat(raw) {
  const s = String(raw || "").toUpperCase().replace(/[\s.\-_/]/g, "");
  const m = s.match(/^([A-Z]{2})([A-Z0-9+*]{2,14})$/);
  if (!m) return null;
  let cc = m[1] === "GR" ? "EL" : m[1];
  if (!CC.has(cc)) return null;
  return { cc, num: m[2], shape_ok: SHAPE[cc] ? SHAPE[cc].test(m[2]) : true };
}
const dis = (v) => (v && v !== "---" ? v : null);

export const vatCheckTool = {
  slug: "vat-check",
  path: "/api/x402/vat-check",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno EU VAT Check (VIES)",
  tags: ["vat", "eu", "vies", "b2b", "invoicing", "compliance", "kyb"],
  description:
    "Validate an EU VAT number before invoicing or onboarding a B2B customer. Checks the format, then asks the European Commission VIES service whether the number is active and returns the registered name and address where the member state discloses them (Germany and some others do not). Accepts EL or GR for Greece and XI for Northern Ireland. $0.01 USDC on Base. Not charged if VIES is unavailable for that country. Card plan: sipi_ key.",
  params: { vat: { description: "VAT number with 2-letter country prefix, e.g. EL998771234, DE811128135, IE6388047V", example: "IE6388047V" } },
  required: ["vat"],
  exampleQuery: { vat: "IE6388047V" },
  outputSchema: {
    type: "object",
    properties: {
    "reason": {"type":"string","nullable":true}, vat: { type: "string" }, country: { type: "string" }, valid: { type: "boolean" }, name: { type: ["string", "null"] }, address: { type: ["string", "null"] }, checked_at: { type: "string" }, "name_disclosed": { "type": "boolean" }, "vies_status": { "type": "string" }, "source": { "type": "string" }, "note": { "type": "string" }, "error": { "type": "string", description: "present only when the check could not complete (vies_unreachable / vies_member_state_unavailable / invalid_vat_format); no payment is taken for these" }, "details": { "type": "string", description: "failure detail from the VIES gateway, present only with error" }, "hint": { "type": "string", description: "usage hint for invalid_vat_format" } },
    required: ["vat", "country", "valid", "checked_at"],
  },
  outputExample: {
      "vat": "IE6388047V",
      "country": "IE",
      "valid": true,
      "name": "GOOGLE IRELAND LIMITED",
      "address": "3RD FLOOR, GORDON HOUSE, BARROW STREET, DUBLIN 4",
      "name_disclosed": true,
      "vies_status": "VALID",
      "checked_at": "2026-12-14T12:49:19.713Z",
      "source": "European Commission VIES",
      "note": "VIES confirms registration status only; it does not prove the caller is dealing with that company."
    },
  validate(q) {
    const raw = q && q.vat;
    if (raw === undefined || raw === null || String(raw).trim() === "") {
      return { ok: false, error: "missing_vat", hint: "vat=IE6388047V (country prefix + number)" };
    }
    const p = parseVat(raw);
    if (!p) return { ok: false, error: "invalid_vat_format", hint: "country prefix + number, e.g. IE6388047V" };
    return { ok: true, value: p };
  },
  async run({ cc, num, shape_ok }, { fetch: fetchImpl, lookup }) {
    if (!shape_ok) {
      return { ok: true, result: { vat: cc + num, country: cc, valid: false, name: null, address: null, name_disclosed: false, reason: "format_invalid_for_country", checked_at: new Date().toISOString(), source: "format check only (VIES not queried)", note: "The number does not match the national format, so VIES was not asked." } };
    }
    let r;
    try { r = await fetchJson(fetchImpl, `${VIES}/${cc}/vat/${encodeURIComponent(num)}`, { timeout: 15000, lookup }); } catch (e) {
      return { ok: false, status: 502, error: "vies_unreachable", note: "VIES did not answer, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    const j = r.json;
    if (!j || (r.status >= 500) || j.userError === "MS_UNAVAILABLE" || j.userError === "SERVICE_UNAVAILABLE" || j.userError === "MS_MAX_CONCURRENT_REQ" || j.userError === "GLOBAL_MAX_CONCURRENT_REQ" || j.userError === "TIMEOUT" || (j.actionSucceed === false && j.errorWrappers)) {
      return { ok: false, status: 424, error: "vies_member_state_unavailable", note: "VIES could not answer for this country right now, so no payment was taken. Retry later.", details: j && (j.userError || (j.errorWrappers || []).map((e) => e.error).join(",")) };
    }
    const valid = j.isValid === true;
    return { ok: true, result: { vat: cc + num, country: cc, valid, name: valid ? dis(j.name) : null, address: valid ? dis(j.address) : null, name_disclosed: valid ? Boolean(dis(j.name)) : false, vies_status: j.userError || null, checked_at: new Date().toISOString(), source: "European Commission VIES", note: "VIES confirms registration status only; it does not prove the caller is dealing with that company." } };
  },
};
