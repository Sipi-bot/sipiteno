// x402-phone: normalize phone numbers to E.164, offline.
// Agents that collect or clean leads need one canonical format.
// Pure JS: digits extraction, country code detection from 14
// common dialing codes, per-country length ranges. No upstream,
// never rate-limited. Send phone=...&country=UA (optional default
// country). Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-phone-preview.

const CC = { "1": ["us","ca"], "7": ["ru","kz"], "20": ["eg"], "27": ["za"], "30": ["gr"], "31": ["nl"], "32": ["be"], "33": ["fr"], "34": ["es"], "36": ["hu"], "39": ["it"], "40": ["ro"], "41": ["ch"], "43": ["at"], "44": ["gb"], "45": ["dk"], "46": ["se"], "47": ["no"], "48": ["pl"], "49": ["de"], "51": ["pe"], "52": ["mx"], "53": ["cu"], "54": ["ar"], "55": ["br"], "56": ["cl"], "57": ["co"], "58": ["ve"], "60": ["my"], "61": ["au"], "62": ["id"], "63": ["ph"], "64": ["nz"], "65": ["sg"], "66": ["th"], "81": ["jp"], "82": ["kr"], "84": ["vn"], "86": ["cn"], "90": ["tr"], "91": ["in"], "92": ["pk"], "93": ["af"], "94": ["lk"], "95": ["mm"], "98": ["ir"], "212": ["ma"], "213": ["dz"], "216": ["tn"], "218": ["ly"], "220": ["gm"], "233": ["gh"], "234": ["ng"], "254": ["ke"], "255": ["tz"], "256": ["ug"], "260": ["zm"], "263": ["zw"], "351": ["pt"], "353": ["ie"], "355": ["al"], "358": ["fi"], "359": ["bg"], "370": ["lt"], "371": ["lv"], "372": ["ee"], "380": ["ua"], "385": ["hr"], "386": ["si"], "420": ["cz"], "421": ["sk"], "901": ["xx"], "961": ["lb"], "963": ["sy"], "966": ["sa"], "971": ["ae"], "972": ["il"], "995": ["ge"], "998": ["uz"] };
const RANGE = { us: [10, 10], ca: [10, 10], gb: [10, 10], ua: [9, 9], pl: [9, 9], de: [7, 11], fr: [9, 9], es: [9, 9], it: [9, 11], nl: [9, 9], in: [10, 10], au: [9, 9], br: [10, 11], jp: [9, 10], cn: [9, 11], ru: [10, 10], kz: [10, 10], gr: [10, 10], ro: [9, 9], tr: [10, 10] };

function detectCC(nat) {
  const best = Object.keys(CC).filter(c => nat.startsWith(c)).sort((a, b) => b.length - a.length)[0];
  return best ? { cc: best, iso: CC[best][0] } : null;
}

export const phoneTool = {
  slug: "x402-phone",
  path: "/api/x402/x402-phone",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Phone",
  tags: ["phone", "leads", "normalization"],
  description:
    "Normalize phone numbers to E.164 offline: digits extraction, country detection from 70+ dialing codes, optional default country (phone=...&country=UA), validity check, national format. $0.002 USDC on Base. Preview at /api/x402/x402-phone-preview.",
  params: { phone: { description: "phone in any format" }, country: { description: "default ISO country when no +code, e.g. UA" } },
  required: ["phone"],
  exampleQuery: { phone: "050 123 4567", country: "UA" },
  outputSchema: { type: "object", properties: { e164: { type: "string" }, valid: { type: "boolean" }, "country": { "type": "string" }, "country_code": { "type": "string" }, "national": { "type": "string" }, "digits": { "type": "number" }, "note": { "type": ["string", "null"] } }, required: ["e164", "valid"] },
  outputExample: {
      "valid": true,
      "e164": "+380501234567",
      "country": "UA",
      "country_code": "+380",
      "national": "501234567",
      "digits": 10,
      "note": null
    },
  validate(q) {
    const raw = String(q?.phone ?? "").trim();
    if (!raw) return { ok: false, error: "phone_required" };
    const country = String(q?.country ?? "").trim().toLowerCase() || null;
    return { ok: true, value: { raw, country } };
  },
  async run(v) {
    const digits = v.raw.replace(/\D/g, "");
    if (!digits) return { ok: false, error: "no_digits" };
    let nat = digits, cc = null, iso = null;
    if (v.raw.trim().startsWith("+") || (nat.length > 7 && (nat.startsWith("00")))) {
      nat = nat.startsWith("00") ? nat.slice(2) : nat;
      const det = detectCC(nat);
      if (det) { cc = det.cc; iso = det.iso.toUpperCase(); nat = nat.slice(cc.length); }
    }
    if (!cc && v.country) iso = v.country.toUpperCase();
    const national = nat.replace(/^0+/, "");
    const range = iso ? RANGE[iso.toLowerCase()] : null;
    const valid = range ? national.length >= range[0] && national.length <= range[1] : national.length >= 6 && national.length <= 14;
    const ccOut = cc || (iso ? Object.keys(CC).find(k => CC[k].includes(iso.toLowerCase())) : null);
    const e164 = valid && ccOut ? `+${ccOut}${national}` : null;
    return { ok: true, result: {
      valid, e164,
      country: iso, country_code: ccOut ? `+${ccOut}` : null,
      national: national, digits: digits.length,
      note: valid ? null : "length does not match known range for country; not auto-corrected",
    } };
  },
};
