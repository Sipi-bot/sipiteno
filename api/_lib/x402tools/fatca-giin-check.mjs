// fatca-giin-check ($0.10): GIIN format check plus IRS monthly FFI list lookup.
// The 529k-row IRS CSV is stored as gzip shards keyed by the first two GIIN characters
// so the Vercel function loads one small shard per call.
import { loadFfiMeta, loadFfiShard } from "./wave3-data.mjs";

export const DISCLAIMER = "Registry check against the IRS monthly FFI list snapshot. Format alone does not prove registration. Signals, not tax advice.";

// GIIN: 6 + 5 alphanumeric (IRS excludes letter O), 2-letter category, 3-digit ISO numeric country.
export const GIIN_RE = /^[A-NP-Z0-9]{6}\.[A-NP-Z0-9]{5}\.[A-Z]{2}\.[0-9]{3}$/;

export function normalizeGiin(raw) {
  const s = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return null;
  if (GIIN_RE.test(s)) return s;
  const compact = s.replace(/[.\-]/g, "");
  if (compact.length === 16) {
    const dotted = compact.slice(0, 6) + "." + compact.slice(6, 11) + "." + compact.slice(11, 13) + "." + compact.slice(13);
    if (GIIN_RE.test(dotted)) return dotted;
  }
  return null;
}

export function validateQuery(q = {}) {
  const raw = String(q.giin ?? q.id ?? "").trim();
  if (!raw) return { ok: false, error: "missing_giin", hint: "Provide ?giin=09XCEX.00000.LE.826" };
  const giin = normalizeGiin(raw);
  if (!giin) return { ok: false, error: "invalid_giin_format", hint: "GIIN format is XXXXXX.XXXXX.XX.XXX, e.g. 09XCEX.00000.LE.826" };
  return { ok: true, value: { giin } };
}

export async function runFatcaGiinCheck(val, deps = {}) {
  let meta, shard;
  try {
    meta = loadFfiMeta(deps);
    shard = loadFfiShard(val.giin.slice(0, 2), deps);
  } catch (e) {
    return { ok: false, status: 424, error: "ffi_list_unavailable", details: String(e && e.message || e).slice(0, 160), note: "IRS FFI list snapshot could not be loaded; no payment was taken." };
  }
  if (!meta || !meta.snapshot_date) {
    return { ok: false, status: 424, error: "ffi_list_unavailable", note: "IRS FFI list snapshot is missing; no payment was taken." };
  }
  const hit = deps.ffiLookup ? deps.ffiLookup(val.giin) : shard[val.giin];
  const found = Boolean(hit);
  const name = found ? (Array.isArray(hit) ? hit[0] : hit.name) : null;
  const country = found ? (Array.isArray(hit) ? hit[1] : hit.country) : null;
  return {
    ok: true,
    result: {
      giin: val.giin,
      format_valid: true,
      registered: found,
      ffi_name: name || null,
      country: country || null,
      category: val.giin.split(".")[2],
      snapshot_date: meta.snapshot_date,
      list_row_count: meta.row_count || null,
      source: meta.source,
      source_url: meta.source_url,
      checked_at: new Date().toISOString(),
      disclaimer: DISCLAIMER,
    },
  };
}

export const fatcaGiinCheckTool = {
  slug: "fatca-giin-check",
  path: "/api/x402/fatca-giin-check",
  method: "GET",
  priceAtomic: 100000,
  priceLabel: "0.10",
  serviceName: "Sipiteno FATCA GIIN Check",
  tags: ["fatca", "giin", "irs", "ffi", "kyc", "kyb", "onboarding", "compliance"],
  description: "FATCA GIIN check by Sipiteno: validate a counterparty FATCA GIIN and look it up on the IRS monthly FFI list. Returns FFI legal name, country, category, and list snapshot date. Built for bank, fund admin, and cross-border payment onboarding agents. $0.10 USDC per call on Base/BSC or MPP. Not charged when the GIIN format is invalid or the registry snapshot is unavailable.",
  params: {
    giin: { description: "FATCA GIIN, e.g. 09XCEX.00000.LE.826" },
    id: { description: "Alias for giin; used when giin is absent" },
  },
  required: ["giin"],
  inputRequiredAnyOf: ["giin", "id"],
  exampleInput: { giin: "09XCEX.00000.LE.826" },
  exampleQuery: { giin: "09XCEX.00000.LE.826" },
  outputSchema: {
    type: "object",
    properties: {
      giin: { type: "string" },
      format_valid: { type: "boolean" },
      registered: { type: "boolean" },
      ffi_name: { type: ["string", "null"] },
      country: { type: ["string", "null"] },
      snapshot_date: { type: "string" },
    },
    required: ["giin", "format_valid", "registered", "snapshot_date"],
  },
  outputExample: { giin: "09XCEX.00000.LE.826", format_valid: true, registered: true, ffi_name: "HSBC Bank plc", country: "UNITED KINGDOM", snapshot_date: "2026-12-18" },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runFatcaGiinCheck(q, deps); },
};
