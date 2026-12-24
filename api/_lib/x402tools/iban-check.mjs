// IBAN + BIC Check: offline validation, no upstream. ISO 13616 country length + ISO 7064 mod-97 check digits,
// bank code extraction, SEPA scope, BIC (ISO 9362) format, and IBAN/BIC consistency. Nothing stored.
// Country table from the SWIFT IBAN Registry (lengths and bank identifier positions), checked against registry examples.
// [length, bank code offset in BBAN, bank code length, sepa]
export const IBAN_COUNTRIES = {
  AD: [24, 0, 4, true], AE: [23, 0, 3, false], AL: [28, 0, 3, false], AT: [20, 0, 5, true], AZ: [28, 0, 4, false], BA: [20, 0, 3, false],
  BE: [16, 0, 3, true], BG: [22, 0, 4, true], BH: [22, 0, 4, false], BI: [27, 0, 5, false], BR: [29, 0, 8, false], BY: [28, 0, 4, false],
  CH: [21, 0, 5, true], CR: [22, 0, 4, false], CY: [28, 0, 3, true], CZ: [24, 0, 4, true], DE: [22, 0, 8, true], DJ: [27, 0, 5, false],
  DK: [18, 0, 4, true], DO: [28, 0, 4, false], EE: [20, 0, 2, true], EG: [29, 0, 4, false], ES: [24, 0, 4, true], FI: [18, 0, 3, true],
  FK: [18, 0, 2, false], FO: [18, 0, 4, false], FR: [27, 0, 5, true], GB: [22, 0, 4, true], GE: [22, 0, 2, false], GI: [23, 0, 4, true],
  GL: [18, 0, 4, false], GR: [27, 0, 3, true], GT: [28, 0, 4, false], HN: [28, 0, 4, false], HR: [21, 0, 7, true], HU: [28, 0, 3, true],
  IE: [22, 0, 4, true], IL: [23, 0, 3, false], IQ: [23, 0, 4, false], IS: [26, 0, 4, true], IT: [27, 1, 5, true], JO: [30, 0, 4, false],
  KW: [30, 0, 4, false], KZ: [20, 0, 3, false], LB: [28, 0, 4, false], LC: [32, 0, 4, false], LI: [21, 0, 5, true], LT: [20, 0, 5, true],
  LU: [20, 0, 3, true], LV: [21, 0, 4, true], LY: [25, 0, 3, false], MC: [27, 0, 5, true], MD: [24, 0, 2, false], ME: [22, 0, 3, false],
  MK: [19, 0, 3, false], MN: [20, 0, 4, false], MR: [27, 0, 5, false], MT: [31, 0, 4, true], MU: [30, 0, 6, false], NI: [28, 0, 4, false],
  NL: [18, 0, 4, true], NO: [15, 0, 4, true], OM: [23, 0, 3, false], PK: [24, 0, 4, false], PL: [28, 0, 3, true], PS: [29, 0, 4, false],
  PT: [25, 0, 4, true], QA: [29, 0, 4, false], RO: [24, 0, 4, true], RS: [22, 0, 3, false], RU: [33, 0, 9, false], SA: [24, 0, 2, false],
  SC: [31, 0, 6, false], SD: [18, 0, 2, false], SE: [24, 0, 3, true], SI: [19, 0, 5, true], SK: [24, 0, 4, true], SM: [27, 1, 5, true],
  SO: [23, 0, 4, false], ST: [25, 0, 4, false], SV: [28, 0, 4, false], TL: [23, 0, 3, false], TN: [24, 0, 2, false], TR: [26, 0, 5, false],
  UA: [29, 0, 6, false], VA: [22, 0, 3, true], VG: [24, 0, 4, false], XK: [20, 0, 4, false], YE: [30, 0, 4, false],
};
// EPC approved SEPA scheme participation for these during 2024-2025; reachability depends on each bank's adherence.
const SEPA_NEW = new Set(["AL", "MD", "ME", "MK"]);
const EU_EEA = new Set("AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK IS LI NO".split(" "));
// territories that use another country's IBAN prefix (BIC country may differ from IBAN country)
const TERRITORY = { FR: ["GF", "GP", "MQ", "RE", "YT", "PM", "BL", "MF", "NC", "PF", "WF", "TF", "MC"], GB: ["GG", "JE", "IM"], FI: ["AX"], ES: ["IC", "EA"], DK: ["FO", "GL"], IT: ["SM", "VA"], CH: ["LI"] };
// countries where the IBAN bank code is the first 4 letters of the BIC
const BIC_IN_IBAN = new Set(["GB", "IE", "NL", "GI", "MT", "BH", "KW", "QA", "JO", "IQ", "GE", "VG", "LC", "SC", "MU", "AZ", "BY", "PS", "GT", "SV"]);
const ISO2 = new Set(("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW").split(" "));

export function mod97(s) {
  let r = 0;
  for (const ch of s) {
    const v = ch >= "A" && ch <= "Z" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) r = (r * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return r;
}
export function cleanIban(raw) { return String(raw || "").toUpperCase().replace(/^IBAN[:\s]*/, "").replace(/[\s\-.]/g, ""); }
export function checkIban(raw) {
  const iban = cleanIban(raw);
  const out = { iban, valid: false, country: iban.slice(0, 2) || null, problems: [] };
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(iban)) { out.problems.push("bad_characters_or_shape"); return out; }
  const c = IBAN_COUNTRIES[out.country];
  if (!c) { out.problems.push("country_does_not_use_iban"); out.check_digits_ok = mod97(iban.slice(4) + iban.slice(0, 4)) === 1; return out; }
  const [len, bOff, bLen, sepa] = c;
  out.expected_length = len; out.length = iban.length;
  if (iban.length !== len) out.problems.push(iban.length < len ? "too_short_for_country" : "too_long_for_country");
  out.check_digits_ok = mod97(iban.slice(4) + iban.slice(0, 4)) === 1;
  if (!out.check_digits_ok) out.problems.push("check_digits_wrong");
  if (["00", "01", "99"].includes(iban.slice(2, 4))) out.problems.push("reserved_check_digits");
  const bban = iban.slice(4);
  out.bban = bban;
  out.bank_code = bban.slice(bOff, bOff + bLen) || null;
  out.sepa = sepa || SEPA_NEW.has(out.country);
  if (SEPA_NEW.has(out.country)) out.sepa_note = "SEPA participation approved 2024-2025; confirm the receiving bank is reachable";
  out.eu_eea = EU_EEA.has(out.country);
  out.valid = out.problems.length === 0;
  out.formatted = iban.replace(/(.{4})/g, "$1 ").trim();
  return out;
}
export function checkBic(raw) {
  const bic = String(raw || "").toUpperCase().replace(/\s/g, "");
  const m = bic.match(/^([A-Z]{4})([A-Z]{2})([A-Z0-9]{2})([A-Z0-9]{3})?$/);
  const out = { bic, valid: false, problems: [] };
  if (!m) { out.problems.push("bad_format"); return out; }
  out.bank = m[1]; out.country = m[2]; out.location = m[3]; out.branch = m[4] || "XXX";
  if (!ISO2.has(out.country)) out.problems.push("unknown_country");
  if (out.location[1] === "0") out.test_bic = true;
  if (out.location[1] === "1") out.passive_participant = true;
  out.valid = out.problems.length === 0;
  return out;
}
export function consistency(ib, bc) {
  if (!ib || !bc || !bc.valid || !ib.country) return null;
  const same = ib.country === bc.country || (TERRITORY[ib.country] || []).includes(bc.country);
  const r = { country_match: same };
  if (BIC_IN_IBAN.has(ib.country) && ib.bank_code && /^[A-Z]{4}$/.test(ib.bank_code)) r.bank_code_match = ib.bank_code === bc.bank;
  return r;
}

export const ibanCheckTool = {
  slug: "iban-check",
  path: "/api/x402/iban-check",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno IBAN + BIC Check",
  tags: ["iban", "bic", "swift", "sepa", "payments", "invoicing", "bank", "validation"],
  description:
    "Validate an IBAN before an agent pays or saves bank details: country length (89 IBAN countries), mod-97 check digits, bank code, SEPA scope. Optional BIC: ISO 9362 format, test BIC, and whether its country and bank code fit the IBAN (catches swapped details in GB, IE, NL). Offline, instant, nothing stored. It proves the number is well-formed, not that the account exists or who owns it. $0.005 USDC on Base. Card plan: sipi_ key.",
  params: {
    iban: { description: "IBAN with or without spaces, e.g. DE89 3704 0044 0532 0130 00" },
    bic: { description: "Optional BIC/SWIFT code, 8 or 11 characters, e.g. COBADEFFXXX" },
    now: { description: "optional ISO timestamp recorded as checked_at (deterministic examples/tests); defaults to now" },
  },
  required: ["iban"],
  exampleQuery: { iban: "GB29NWBK60161331926819", bic: "NWBKGB2L", now: "2026-12-14T12:00:00.000Z" },
  outputSchema: {
    type: "object",
    properties: { valid: { type: "boolean" }, iban: { type: "object" }, bic: { type: ["object", "null"] }, consistency: { type: ["object", "null"] }, checked_at: { type: "string" }, "note": { "type": "string" } },
    required: ["valid", "iban", "checked_at"],
  },
  outputExample: {
    valid: true,
    iban: { iban: "GB29NWBK60161331926819", valid: true, country: "GB", problems: [], expected_length: 22, length: 22, check_digits_ok: true, bban: "NWBK60161331926819", bank_code: "NWBK", sepa: true, eu_eea: false, formatted: "GB29 NWBK 6016 1331 9268 19" },
    bic: { bic: "NWBKGB2L", valid: true, problems: [], bank: "NWBK", country: "GB", location: "2L", branch: "XXX" },
    consistency: { country_match: true, bank_code_match: true },
    checked_at: "2026-12-14T12:00:00.000Z",
    note: "Format and check-digit validation only. It does not confirm the account exists, is open, or belongs to the named payee.",
  },
  validate(q) {
    const iban = cleanIban(q.iban);
    if (iban.length < 5 || iban.length > 40 || !/^[A-Z0-9]+$/.test(iban)) return { ok: false, error: "invalid_iban_input", hint: "iban=2 letters + 2 digits + up to 30 letters/digits, e.g. GB29NWBK60161331926819" };
    const bic = q.bic ? String(q.bic).trim() : null;
    if (bic && (bic.length > 14 || !/^[A-Za-z0-9 ]+$/.test(bic))) return { ok: false, error: "invalid_bic_input", hint: "bic=8 or 11 letters/digits, e.g. NWBKGB2L" };
    let now;
    if (q.now !== undefined && String(q.now).trim() !== "") {
      const parsed = Date.parse(q.now);
      if (Number.isNaN(parsed)) return { ok: false, error: "invalid_now", hint: "now=ISO timestamp, e.g. 2026-12-14T12:00:00.000Z" };
      now = new Date(parsed).toISOString();
    }
    return { ok: true, value: { iban, bic, now } };
  },
  async run({ iban, bic, now }) {
    const ib = checkIban(iban);
    const bc = bic ? checkBic(bic) : null;
    const cons = consistency(ib, bc);
    const valid = ib.valid && (!bc || (bc.valid && (!cons || (cons.country_match && cons.bank_code_match !== false))));
    return { ok: true, result: { valid, iban: ib, bic: bc, consistency: cons, checked_at: now ? new Date(now).toISOString() : new Date().toISOString(), note: "Format and check-digit validation only. It does not confirm the account exists, is open, or belongs to the named payee." } };
  },
};
