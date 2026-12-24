// mic-lookup ($0.01): ISO 10383 Market Identifier Code lookup against the SWIFT/ISO snapshot.
import { loadMicSnapshot } from "./wave3-data.mjs";

export const DISCLAIMER = "Lookup against the published ISO 10383 MIC snapshot. Status and operating MIC links change when ISO publishes a new list. Signals, not guarantees.";

export function normalizeMic(raw) {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!s) return null;
  if (!/^[A-Z0-9]{4}$/.test(s)) return null;
  return s;
}

export function validateQuery(q = {}) {
  const raw = String(q.mic ?? q.code ?? "").trim();
  if (!raw) return { ok: false, error: "missing_mic", hint: "Provide ?mic=XNYS" };
  const mic = normalizeMic(raw);
  if (!mic) return { ok: false, error: "invalid_mic", hint: "MIC must be a 4-character ISO 10383 code, e.g. XNYS" };
  return { ok: true, value: { mic } };
}

export function lookupMic(mic, snapshot) {
  const rec = snapshot && snapshot.records ? snapshot.records[mic] : null;
  if (!rec) return null;
  return rec;
}

export async function runMicLookup(val, deps = {}) {
  let snapshot;
  try {
    snapshot = loadMicSnapshot(deps);
  } catch (e) {
    return { ok: false, status: 424, error: "mic_registry_unavailable", details: String(e && e.message || e).slice(0, 160), note: "ISO MIC snapshot could not be loaded; no payment was taken." };
  }
  if (!snapshot || !snapshot.records || !snapshot.snapshot_date) {
    return { ok: false, status: 424, error: "mic_registry_unavailable", note: "ISO MIC snapshot is missing; no payment was taken." };
  }
  const rec = lookupMic(val.mic, snapshot);
  if (!rec) {
    return { ok: false, status: 404, error: "unknown_mic", hint: "No ISO 10383 record for " + val.mic, note: "Unknown MIC; no payment was taken." };
  }
  return {
    ok: true,
    result: {
      mic: rec.mic,
      found: true,
      market_name: rec.market_name,
      operating_mic: rec.operating_mic,
      lei: rec.lei,
      country: rec.country,
      city: rec.city,
      status: rec.status,
      type: rec.type,
      legal_entity_name: rec.legal_entity_name,
      last_update: rec.last_update,
      expiry: rec.expiry,
      snapshot_date: snapshot.snapshot_date,
      source: snapshot.source,
      source_url: snapshot.source_url,
      checked_at: new Date().toISOString(),
      disclaimer: DISCLAIMER,
    },
  };
}

export const micLookupTool = {
  slug: "mic-lookup",
  path: "/api/x402/mic-lookup",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno ISO 10383 MIC Lookup",
  tags: ["mic", "iso10383", "mifid", "emir", "trade-reporting", "lei", "market-data"],
  description: "mic-lookup: resolve an ISO 10383 Market Identifier Code to market name, operating MIC, LEI, country, city, and status from the published ISO MIC snapshot. Built for MiFID II / EMIR reporting and broker agents. $0.01 USDC per call on Base/BSC or MPP. Not charged when the MIC is invalid or unknown.",
  params: { mic: { description: "ISO 10383 MIC, 4 characters, e.g. XNYS" } },
  required: ["mic"],
  exampleInput: { mic: "XNYS" },
  exampleQuery: { mic: "XNYS" },
  outputSchema: {
    type: "object",
    properties: {
      mic: { type: "string" },
      found: { type: "boolean" },
      market_name: { type: "string" },
      operating_mic: { type: "string" },
      lei: { type: ["string", "null"] },
      country: { type: "string" },
      status: { type: "string" },
      snapshot_date: { type: "string" },
    },
    required: ["mic", "found", "market_name", "operating_mic", "country", "status", "snapshot_date"],
  },
  outputExample: { mic: "XNYS", found: true, market_name: "NEW YORK STOCK EXCHANGE, INC.", operating_mic: "XNYS", lei: "5493000F4ZO33MV32P92", country: "US", status: "ACTIVE", snapshot_date: "2026-12-14" },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runMicLookup(q, deps); },
};
