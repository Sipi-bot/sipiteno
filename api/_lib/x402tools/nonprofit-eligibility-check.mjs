// nonprofit-eligibility-check ($0.02): US EIN eligibility against IRS EO data.
// Live lookup uses ProPublica Nonprofit Explorer, which republishes the IRS Exempt
// Organizations Business Master File. Revocation is checked against the IRS Automatic
// Revocation of Exemption snapshot. Fail closed on invalid EIN or upstream outage.
import { einIsRevoked, loadRevocationMeta } from "./wave3-data.mjs";

export const DISCLAIMER = "Eligibility signals from IRS Exempt Organizations data as republished by ProPublica Nonprofit Explorer, plus the IRS auto-revocation snapshot. Not tax or legal advice.";
const PROPUBLICA = "https://projects.propublica.org/nonprofits/api/v2/organizations/";
const TIMEOUT_MS = 5000;

const DEDUCTIBILITY = {
  1: "contributions_deductible",
  2: "contributions_not_deductible",
  4: "deductible_by_treaty",
};

export function normalizeEin(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length !== 9) return null;
  if (/^0+$/.test(digits)) return null;
  return digits;
}

export function formatEin(ein) {
  return ein.slice(0, 2) + "-" + ein.slice(2);
}

export function validateQuery(q = {}) {
  const raw = String(q.ein ?? q.ein_number ?? "").trim();
  if (!raw) return { ok: false, error: "missing_ein", hint: "Provide ?ein=53-0196605" };
  const ein = normalizeEin(raw);
  if (!ein) return { ok: false, error: "invalid_ein", hint: "EIN must be 9 digits, e.g. 53-0196605" };
  return { ok: true, value: { ein } };
}

function subsectionLabel(code) {
  const n = Number(code);
  if (n === 3) return "501(c)(3)";
  if (Number.isFinite(n) && n > 0) return "501(c)(" + n + ")";
  return null;
}

export async function runNonprofitEligibility(val, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const url = PROPUBLICA + val.ein + ".json";
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: "application/json", "User-Agent": "SipitenoBot/1.0 (+https://sipiteno.com)" },
      signal: AbortSignal.timeout(deps.timeoutMs || TIMEOUT_MS),
    });
  } catch (e) {
    return { ok: false, status: 424, error: "eo_lookup_unavailable", details: String(e && e.message || e).slice(0, 160), note: "Exempt Organizations lookup did not answer; no payment was taken." };
  }
  if (response.status === 404) {
    let revoked = false;
    let revMeta = null;
    try {
      revMeta = loadRevocationMeta(deps);
      revoked = einIsRevoked(val.ein, deps);
    } catch {
      revMeta = null;
    }
    return {
      ok: true,
      result: {
        ein: formatEin(val.ein),
        found: false,
        eligible_501c3: false,
        deductible: false,
        organization_name: null,
        city: null,
        state: null,
        subsection: null,
        deductibility: null,
        revocation_status: revoked ? "auto_revoked" : (revMeta ? "not_on_auto_revocation_list" : "unavailable"),
        revocation_snapshot_date: revMeta && revMeta.snapshot_date || null,
        source: "ProPublica Nonprofit Explorer / IRS EO BMF",
        checked_at: new Date().toISOString(),
        disclaimer: DISCLAIMER,
      },
    };
  }
  if (!response.ok) {
    return { ok: false, status: 424, error: "eo_lookup_http_" + response.status, note: "Exempt Organizations lookup returned an error; no payment was taken." };
  }
  let body;
  try { body = await response.json(); } catch {
    return { ok: false, status: 424, error: "eo_lookup_bad_json", note: "Exempt Organizations lookup returned unreadable JSON; no payment was taken." };
  }
  const org = body && body.organization;
  if (!org || !org.ein) {
    return { ok: false, status: 424, error: "eo_lookup_empty", note: "Exempt Organizations lookup returned no organization record; no payment was taken." };
  }
  let revoked = false;
  let revMeta = null;
  try {
    revMeta = loadRevocationMeta(deps);
    revoked = einIsRevoked(val.ein, deps);
  } catch (e) {
    return { ok: false, status: 424, error: "revocation_list_unavailable", details: String(e && e.message || e).slice(0, 160), note: "IRS revocation snapshot could not be loaded; no payment was taken." };
  }
  const subsection = Number(org.subsection_code);
  const deductCode = Number(org.deductibility_code);
  const deductible = deductCode === 1 || deductCode === 4;
  const eligible = subsection === 3 && deductible && !revoked;
  return {
    ok: true,
    result: {
      ein: formatEin(val.ein),
      found: true,
      eligible_501c3: eligible,
      deductible,
      organization_name: org.name || null,
      city: org.city || null,
      state: org.state || null,
      zipcode: org.zipcode || null,
      subsection: subsectionLabel(org.subsection_code),
      subsection_code: Number.isFinite(subsection) ? subsection : null,
      deductibility: DEDUCTIBILITY[deductCode] || (org.deductibility_code != null ? String(org.deductibility_code) : null),
      deductibility_code: Number.isFinite(deductCode) ? deductCode : null,
      ntee_code: org.ntee_code || null,
      ruling_date: org.ruling_date || null,
      revocation_status: revoked ? "auto_revoked" : "not_on_auto_revocation_list",
      revocation_snapshot_date: revMeta && revMeta.snapshot_date || null,
      source: "ProPublica Nonprofit Explorer / IRS EO BMF",
      source_url: "https://projects.propublica.org/nonprofits/api/v2",
      irs_bmf_url: "https://www.irs.gov/charities-non-profits/exempt-organizations-business-master-file-extract-eo-bmf",
      checked_at: new Date().toISOString(),
      disclaimer: DISCLAIMER,
    },
  };
}

export const nonprofitEligibilityCheckTool = {
  slug: "nonprofit-eligibility-check",
  path: "/api/x402/nonprofit-eligibility-check",
  method: "GET",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Nonprofit Eligibility Check",
  tags: ["nonprofit", "501c3", "ein", "irs", "pub78", "grants", "donations", "compliance"],
  description: "nonprofit-eligibility-check: confirm whether a US EIN is a 501(c)(3) organization with deductible contributions, using IRS Exempt Organizations data republished by ProPublica, and whether the EIN is on the IRS auto-revocation list. Returns org name, location, deductibility, and revocation status. Built for grant, donor-advised fund, and corporate giving agents. $0.02 USDC per call on Base/BSC or MPP. Not charged when the EIN is invalid or the upstream registry is unavailable.",
  params: { ein: { description: "US EIN, 9 digits, e.g. 53-0196605" } },
  required: ["ein"],
  exampleInput: { ein: "53-0196605" },
  exampleQuery: { ein: "53-0196605" },
  outputSchema: {
    type: "object",
    properties: {
      ein: { type: "string" },
      found: { type: "boolean" },
      eligible_501c3: { type: "boolean" },
      deductible: { type: "boolean" },
      organization_name: { type: ["string", "null"] },
      revocation_status: { type: "string" },
    },
    required: ["ein", "found", "eligible_501c3", "deductible", "revocation_status"],
  },
  outputExample: { ein: "53-0196605", found: true, eligible_501c3: true, deductible: true, organization_name: "American National Red Cross", city: "Washington", state: "DC", revocation_status: "not_on_auto_revocation_list" },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runNonprofitEligibility(q, deps); },
};
