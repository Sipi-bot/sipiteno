// x402-phone-validate: check a phone number against E.164
// rules and identify the country from its calling code, all
// offline. Outreach lists, signup forms and CRM imports need
// bad numbers caught before sending. Send phone= the number
// in any format (spaces, dashes, parentheses ok, with or
// without +). Optional country= an ISO code like UA or US to
// also check the calling code matches. Returns valid, the
// normalized E.164 form, country and digit count. Format and
// calling-code checks only, no carrier lookup. Charged
// $0.002 USDC on Base. Preview at /api/x402/x402-phone-validate-preview.

export const phoneValidateTool = {
  slug: "x402-phone-validate",
  path: "/api/x402/x402-phone-validate",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Phone Validate",
  tags: ["data", "business"],
  description:
    "Check a phone number against E.164 rules and identify the country from its calling code, all offline. Outreach lists, signup forms and CRM imports need bad numbers caught before sending. Send phone= in any format, with or without +. Optional country= an ISO code like UA or US to add the number or fill it in when missing, and check it matches. Returns valid, E.164 form, country, digit count. No carrier lookup. $0.002 USDC on Base. Preview at /api/x402/x402-phone-validate-preview.",
  params: {
    phone: { description: "Phone number, any format", example: "+380 67 123 4567" },
    country: { description: "Expected ISO country code", example: "UA" },
  },
  required: ["phone"],
  exampleQuery: { phone: "+380 67 123 4567" },
  outputSchema: { type: "object", properties: { valid: { type: "boolean" }, "e164": { "type": "string" }, "country": { "type": "string" }, "calling_code": { "type": "string" }, "digits": { "type": "number" } }, required: ["valid"] },
  outputExample: {
      "valid": true,
      "e164": "+380671234567",
      "country": "UA",
      "calling_code": "+380",
      "digits": 12
    },
  validate(q) {
    const phone = String(q?.phone ?? "").trim();
    if (!phone) return { ok: false, error: "missing_phone" };
    if (phone.length > 40) return { ok: false, error: "too_long" };
    const country = String(q?.country ?? "").trim().toUpperCase().slice(0, 2);
    return { ok: true, value: { phone, country } };
  },
  async run(v) {
    const CC = { "1": ["US", "CA"], "7": ["RU", "KZ"], "20": ["EG"], "27": ["ZA"], "30": ["GR"], "31": ["NL"], "32": ["BE"], "33": ["FR"], "34": ["ES"], "36": ["HU"], "39": ["IT"], "40": ["RO"], "41": ["CH"], "43": ["AT"], "44": ["GB"], "45": ["DK"], "46": ["SE"], "47": ["NO"], "48": ["PL"], "49": ["DE"], "51": ["PE"], "52": ["MX"], "53": ["CU"], "54": ["AR"], "55": ["BR"], "56": ["CL"], "57": ["CO"], "58": ["VE"], "60": ["MY"], "61": ["AU"], "62": ["ID"], "63": ["PH"], "64": ["NZ"], "65": ["SG"], "66": ["TH"], "81": ["JP"], "82": ["KR"], "84": ["VN"], "86": ["CN"], "90": ["TR"], "91": ["IN"], "92": ["PK"], "93": ["AF"], "94": ["LK"], "95": ["MM"], "98": ["IR"], "211": ["SS"], "212": ["MA"], "213": ["DZ"], "216": ["TN"], "218": ["LY"], "220": ["GM"], "221": ["SN"], "222": ["MR"], "223": ["ML"], "224": ["GN"], "225": ["CI"], "226": ["BF"], "227": ["NE"], "228": ["TG"], "229": ["BJ"], "230": ["MU"], "231": ["LR"], "232": ["SL"], "233": ["GH"], "234": ["NG"], "235": ["TD"], "236": ["CF"], "237": ["CM"], "238": ["CV"], "239": ["ST"], "240": ["GQ"], "241": ["GA"], "242": ["CG"], "243": ["CD"], "244": ["AO"], "245": ["GW"], "248": ["SC"], "249": ["SD"], "250": ["RW"], "251": ["ET"], "252": ["SO"], "253": ["DJ"], "254": ["KE"], "255": ["TZ"], "256": ["UG"], "257": ["BI"], "258": ["MZ"], "260": ["ZM"], "261": ["MG"], "263": ["ZW"], "264": ["NA"], "265": ["MW"], "266": ["LS"], "267": ["BW"], "268": ["SZ"], "269": ["KM"], "350": ["GI"], "351": ["PT"], "352": ["LU"], "353": ["IE"], "354": ["IS"], "355": ["AL"], "356": ["MT"], "357": ["CY"], "358": ["FI"], "359": ["BG"], "370": ["LT"], "371": ["LV"], "372": ["EE"], "373": ["MD"], "374": ["AM"], "375": ["BY"], "376": ["AD"], "377": ["MC"], "378": ["SM"], "380": ["UA"], "381": ["RS"], "382": ["ME"], "383": ["XK"], "385": ["HR"], "386": ["SI"], "387": ["BA"], "389": ["MK"], "420": ["CZ"], "421": ["SK"], "423": ["LI"], "500": ["FK"], "501": ["BZ"], "502": ["GT"], "503": ["SV"], "504": ["HN"], "505": ["NI"], "506": ["CR"], "507": ["PA"], "509": ["HT"], "590": ["GP"], "591": ["BO"], "592": ["GY"], "593": ["EC"], "595": ["PY"], "597": ["SR"], "598": ["UY"], "852": ["HK"], "853": ["MO"], "855": ["KH"], "856": ["LA"], "880": ["BD"], "886": ["TW"], "960": ["MV"], "961": ["LB"], "962": ["JO"], "963": ["SY"], "964": ["IQ"], "965": ["KW"], "966": ["SA"], "967": ["YE"], "968": ["OM"], "970": ["PS"], "971": ["AE"], "972": ["IL"], "973": ["BH"], "974": ["QA"], "975": ["BT"], "976": ["MN"], "977": ["NP"], "992": ["TJ"], "993": ["TM"], "994": ["AZ"], "995": ["GE"], "996": ["KG"], "998": ["UZ"] };
    let digits = v.phone.replace(/[^0-9]/g, "");
    const hadPlus = v.phone.trim().startsWith("+");
    if (digits.length < 8 || digits.length > 15) return { ok: true, result: { valid: false, digits: digits.length, error: digits.length < 8 ? "too_short" : "too_long" } };
    // strip a leading trunk 0 only for numbers given in national form
    let cc = null, countries = null, e164 = null;
    const tryCc = (d) => {
      for (const len of [3, 2, 1]) {
        const code = d.slice(0, len);
        if (CC[code]) return { code, countries: CC[code], rest: d.length - len };
      }
      return null;
    };
    const body = hadPlus || v.phone.trim().startsWith("0") === false ? digits : digits;
    if (hadPlus) {
      const m = tryCc(digits);
      if (m) { cc = m.code; countries = m.countries; e164 = "+" + digits; }
    } else if (digits.startsWith("00")) {
      const m = tryCc(digits.slice(2));
      if (m) { cc = m.code; countries = m.countries; e164 = "+" + digits.slice(2); }
    } else if (v.country) {
      const code = Object.keys(CC).find((k) => CC[k].includes(v.country));
      if (!code) return { ok: true, result: { valid: false, error: "unknown_country" } };
      if (digits.startsWith("0")) digits = code + digits.slice(1);
      else if (!digits.startsWith(code)) digits = code + digits;
      const m = tryCc(digits);
      if (m) { cc = m.code; countries = m.countries; e164 = "+" + digits; }
    } else {
      const m = tryCc(digits);
      if (m) { cc = m.code; countries = m.countries; e164 = "+" + digits; }
    }
    if (!cc) return { ok: true, result: { valid: false, digits: digits.length, error: "unknown_calling_code" } };
    const country = countries[0];
    const matches_expected = v.country ? countries.includes(v.country) : undefined;
    return { ok: true, result: { valid: true, e164: e164, country, calling_code: "+" + cc, digits: digits.length, ...(v.country ? { matches_expected } : {}) } };
  },
};
