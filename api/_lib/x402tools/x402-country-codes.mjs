// x402-country-codes: country names, ISO codes and currencies, offline.
// Forms, KYC flows and shipping data constantly need country
// names turned into ISO codes and back, plus the currency a
// country pays in. Send country= with a name (Ukraine, or a
// nickname like USA, UK or UAE) or code= with a two-letter ISO
// code (UA) to get the code, the English name and the ISO-4217
// currency from a built-in 250-row table. No network lookups.
// Deterministic. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-country-codes-preview.

import { COUNTRIES } from "./countries-snapshot.mjs";

const ALIAS = {
  usa: "US", uk: "GB", uae: "AE", "south korea": "KR", "north korea": "KP",
  holland: "NL", burma: "MM", "ivory coast": "CI", "cape verde": "CV",
  vietnam: "VN", swaziland: "SZ", macedonia: "MK", "czech republic": "CZ",
  britain: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB",
  "united states": "US", "united states of america": "US",
};

export const countryCodesTool = {
  slug: "x402-country-codes",
  path: "/api/x402/x402-country-codes",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Country Codes",
  tags: ["data", "dev"],
  description:
    "Country names, ISO codes and currencies, offline. country= takes a name or a nickname like USA, UK or UAE and returns the ISO-3166 two-letter code, the name and the ISO-4217 currency (Ukraine becomes UA and UAH); code= does the reverse from a two-letter code. The built-in table covers all 250 countries, matching ignores case and unique partial names; misses list close names. No network lookups. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-country-codes-preview.",
  params: {
    country: { description: "Country name or nickname", example: "Ukraine" },
    code: { description: "Two-letter ISO code", example: "UA" },
  },
  required: [],
  exampleQuery: { country: "Ukraine" },
  outputSchema: { type: "object", properties: { code: { type: "string" }, name: { type: "string" }, "hit": { "type": "boolean" }, "currency": { "type": "string" } }, required: ["code", "name", "currency"] },
  outputExample: {
      "hit": true,
      "code": "UA",
      "name": "Ukraine",
      "currency": "UAH"
    },
  validate(q) {
    const country = q?.country !== undefined ? String(q.country).trim() : null;
    const code = q?.code !== undefined ? String(q.code).trim() : null;
    if (!country && !code) return { ok: false, error: "missing_input", hint: "country= or code=" };
    if (code && !/^[A-Za-z]{2}$/.test(code)) return { ok: false, error: "invalid_code", hint: "two letters" };
    if (country && country.length > 80) return { ok: false, error: "too_long" };
    return { ok: true, value: { country, code: code ? code.toUpperCase() : null } };
  },
  async run(v) {
    if (v.code) {
      const hit = COUNTRIES.find((c) => c[0] === v.code);
      if (!hit) return { ok: true, result: { hit: false, code: v.code, hint: "unknown ISO code" } };
      return { ok: true, result: { hit: true, code: hit[0], name: hit[1], currency: hit[2] || null } };
    }
    const raw = v.country;
    const lc = raw.toLowerCase().replace(/^the /, "");
    if (ALIAS[lc]) {
      const hit = COUNTRIES.find((c) => c[0] === ALIAS[lc]);
      return { ok: true, result: { hit: true, code: hit[0], name: hit[1], currency: hit[2] || null, via_alias: raw } };
    }
    const exact = COUNTRIES.find((c) => c[1].toLowerCase() === lc);
    if (exact) return { ok: true, result: { hit: true, code: exact[0], name: exact[1], currency: exact[2] || null } };
    const partial = COUNTRIES.filter((c) => c[1].toLowerCase().includes(lc) && lc.length >= 3).slice(0, 5);
    if (partial.length === 1) {
      return { ok: true, result: { hit: true, code: partial[0][0], name: partial[0][1], currency: partial[0][2] || null, via_partial: true } };
    }
    return { ok: true, result: { hit: false, query: raw, suggestions: partial.map((c) => c[1]) } };
  },
};
