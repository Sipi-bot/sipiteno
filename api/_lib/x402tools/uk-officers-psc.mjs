// UK Officers & PSC: directors, secretaries and persons with significant control for a
// UK company, from the Companies House public register (free API, key from env).
// Charged only when the company exists and the register answers.

const CH = "https://api.company-information.service.gov.uk";

const authedFetch = (fetchImpl, key, path) =>
  fetchImpl(`${CH}${path}`, {
    headers: {
      Authorization: "Basic " + Buffer.from(key + ":").toString("base64"),
      "User-Agent": "Sipiteno x402 tools; sales@sipiteno.com",
    },
    signal: AbortSignal.timeout(12000),
  });

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o?.[k] ?? null]));
const off = (i) => ({
  name: i.name,
  role: i.officer_role,
  appointed_on: i.appointed_on ?? null,
  resigned_on: i.resigned_on ?? null,
  nationality: i.nationality ?? null,
  occupation: i.occupation ?? null,
  country_of_residence: i.country_of_residence ?? null,
});
const pscItem = (i) => ({
  name: i.name,
  kind: i.kind,
  notified_on: i.notified_on ?? null,
  ceased_on: i.ceased_on ?? null,
  natures_of_control: i.natures_of_control ?? [],
  identification: i.identification
    ? pick(i.identification, ["legal_authority", "legal_form", "place_registered", "registration_number", "country_registered"])
    : null,
});

export const ukOfficersPscTool = {
  slug: "uk-officers-psc",
  path: "/api/x402/uk-officers-psc",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno UK Officers & PSC",
  tags: ["uk", "companies-house", "officers", "directors", "psc", "kyb", "due-diligence", "agents"],
  description:
    "Directors, secretaries and persons with significant control (PSC) for any UK company by its Companies House number, plus the company profile (name, status, type, incorporation date, registered address). Data from the official Companies House public register. Useful before B2B onboarding, invoicing, KYB checks or contract negotiations. $0.02 USDC on Base. Not charged if the company number does not exist or the register cannot be read.",
  params: {
    company_number: {
      description: "UK Companies House number, 8 chars, e.g. 00006400 (omit leading digits is allowed)",
    },
    include_resigned: { description: "true to include resigned officers (default true)", pattern: "^(true|false)$" },
  },
  required: ["company_number"],
  exampleQuery: { company_number: "00006400" },
  outputSchema: {
    type: "object",
    properties: { 
      company: { type: "object" },
      officers: { type: "array" },
      psc: { type: "array" },
      "ok": { "type": "boolean" },
      "status": { "type": ["integer", "null"] },
      "error": { "type": ["string", "null"] },
      "note": { "type": ["string", "null"] },
    },
    required: ["company", "officers", "psc"],
  },
  outputExample: {
    company: { company_number: "00006400", company_name: "EXAMPLE LTD", company_status: "active", type: "ltd", incorporation_date: "1996-06-03", registered_address: { address_line_1: "1 Example Street", locality: "London", postal_code: "EC1A 1BB", country: "England" } },
    officers: [{ name: "SMITH John", role: "director", appointed_on: "2020-01-15", resigned_on: null, nationality: "British", occupation: "Director" }],
    psc: [{ name: "SMITH John", kind: "individual-person-with-significant-control", notified_on: "2016-06-06", ceased_on: null, natures_of_control: ["ownership-of-shares-75-to-100-percent"] }],
    counts: { officers: 1, officers_resigned: 0, psc: 1 },
    source: "Companies House public register",
    note: "Companies House data under Open Government Licence v3.0. PSC rules cover >25% shares or votes; trusts and some entities may be exempt.",
  },
  validate(q) {
    let n = String(q.company_number ?? "").trim().toUpperCase();
    if (!/^[0-9A-Z]{1,10}$/.test(n) || n.length > 10) return { ok: false, error: "invalid_company_number", hint: "8 chars, e.g. 00006400" };
    if (/^\d{1,8}$/.test(n)) n = n.padStart(8, "0");
    const includeResigned = q.include_resigned !== "false";
    return { ok: true, value: { n, includeResigned } };
  },
  async run({ n, includeResigned }, { fetch: fetchImpl }) {
    const key = process.env.COMPANIES_HOUSE_API_KEY || "";
    if (!key) return { ok: false, status: 502, error: "backend_not_configured", note: "no payment was taken" };
    let profile, offData, pscData;
    try {
      const r = await authedFetch(fetchImpl, key, `/company/${n}`);
      if (r.status === 404 || r.status === 400) {
        return { ok: false, status: 404, error: "company_not_found", note: "no payment was taken", details: `no Companies House match for ${n}` };
      }
      if (!r.ok) throw new Error("company_http_" + r.status);
      profile = await r.json();
    } catch (e) {
      return { ok: false, status: 502, error: "register_unreachable", note: "the Companies House register could not be read, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    try {
      const ro = await authedFetch(fetchImpl, key, `/company/${n}/officers?per_page=50`);
      offData = ro.ok ? await ro.json() : { items: [] };
      const rp = await authedFetch(fetchImpl, key, `/company/${n}/persons-with-significant-control?per_page=50`);
      pscData = rp.ok ? await rp.json() : { items: [] };
    } catch {
      offData = { items: [] };
      pscData = { items: [] };
    }
    const officersRaw = (offData.items || []).filter((i) => includeResigned || !i.resigned_on);
    return {
      ok: true,
      result: {
        company: {
          company_number: profile.company_number,
          company_name: profile.company_name,
          company_status: profile.company_status,
          type: profile.type,
          incorporation_date: profile.date_of_creation ?? null,
          jurisdiction: profile.jurisdiction ?? null,
          sic_codes: profile.sic_codes ?? [],
          registered_address: profile.registered_office_address
            ? {
                address_line_1: profile.registered_office_address.address_line_1 ?? null,
                address_line_2: profile.registered_office_address.address_line_2 ?? null,
                locality: profile.registered_office_address.locality ?? null,
                postal_code: profile.registered_office_address.postal_code ?? null,
                country: profile.registered_office_address.country ?? null,
              }
            : null,
        },
        officers: officersRaw.map(off),
        psc: (pscData.items || []).map(pscItem),
        counts: {
          officers: officersRaw.filter((i) => !i.resigned_on).length,
          officers_resigned: officersRaw.filter((i) => i.resigned_on).length,
          psc: (pscData.items || []).length,
        },
        source: "Companies House public register",
        note: "Companies House data under Open Government Licence v3.0. PSC rules cover >25% shares or votes; trusts and some entities may be exempt.",
      },
    };
  },
};
