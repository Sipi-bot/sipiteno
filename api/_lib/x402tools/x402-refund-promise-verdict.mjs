// x402-refund-promise-verdict.mjs (Sipi, 22 Dec 2026)
// Verdict tool: grades whether an x402 seller publishes a machine-readable
// REFUND + DELIVERY promise a buyer agent can verify BEFORE paying.
// Niche gap (verified): the x402 v1 spec has zero mentions of refund, dispute,
// chargeback, reversal, escrow or SLA (x402-foundation issue #4731, active
// through 21 Dec 2026), and issue #4774 documents paid-but-undelivered
// fulfillment and double-pay on retry. The December trust wave (Kertivo,
// Lumiere PayCheck, Settle Watch, Agora402) grades delivery AFTER the fact;
// nobody verifies the seller's promise BEFORE payment. This tool does.
// Convention checked: a JSON document at /.well-known/x402-refund-promise on
// the endpoint's origin (promise_url= overrides). Evidence-only: every
// criterion is decided against the fetched document; a criterion that cannot
// be decided is ok:null and never guessed. Unreachable network = verdict
// "unverifiable" with low confidence. Free preview at
// /api/x402/x402-refund-promise-verdict-preview.
import { assertPublicHttpUrl } from "../ssrf-guard.mjs";

const UA = "SipitenoRefundPromiseVerdict/1.0 (+https://sipiteno.com)";
const FETCH_TIMEOUT = 10000;
const MAX_BYTES = 200000;
const MAX_HOPS = 4;

function crit(id, ok, evidence, note) {
  return { id, ok, evidence, note };
}

// Fetch a URL with the SSRF guard applied to every redirect hop. Never throws.
export async function fetchDoc(rawUrl, fetchImpl) {
  const f = fetchImpl || fetch;
  const rec = {
    url: String(rawUrl).slice(0, 500),
    reachable: false,
    status: null,
    final_url: null,
    content_type: null,
    bytes: 0,
    body_json: null,
    reason: null,
  };
  try {
    let current = await assertPublicHttpUrl(rawUrl);
    let r;
    for (let hop = 0; ; hop++) {
      r = await f(current, {
        headers: { "User-Agent": UA, Accept: "application/json,*/*;q=0.5" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
        redirect: "manual",
      });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location") && hop < MAX_HOPS) {
        try { await r.body?.cancel(); } catch {}
        current = await assertPublicHttpUrl(new URL(r.headers.get("location"), current).toString());
        continue;
      }
      break;
    }
    rec.status = r.status;
    rec.final_url = current.slice(0, 500);
    rec.content_type = r.headers.get("content-type");
    const body = await r.text();
    rec.bytes = body.length;
    rec.reachable = r.status >= 200 && r.status < 300;
    try { rec.body_json = JSON.parse(body); } catch { rec.body_json = null; }
    if (!rec.reachable) rec.reason = `promise URL answered HTTP ${r.status}`;
    else if (rec.body_json === null) rec.reason = "promise URL answered 200 but the body is not JSON";
  } catch (e) {
    rec.reason = `fetch failed: ${String(e && e.message ? e.message : e).slice(0, 160)}`;
  }
  return rec;
}

function findString(obj, keys, depth = 0) {
  if (depth > 4 || obj === null || typeof obj !== "object") return null;
  for (const k of Object.keys(obj)) {
    if (keys.includes(k.toLowerCase())) {
      const v = obj[k];
      if (typeof v === "string" && v.trim()) return v.trim().slice(0, 300);
      if (typeof v === "number" && Number.isFinite(v)) return v;
    }
    const nested = findString(obj[k], keys, depth + 1);
    if (nested !== null) return nested;
  }
  return null;
}

export function refundPromiseVerdict(q, doc, promiseUrl) {
  const endpointUrl = q.url;
  const criteria = [];

  // 1. promise published at the well-known path
  const published = doc.reachable && doc.body_json !== null;
  criteria.push(crit(
    "promise_published",
    published,
    published
      ? `GET ${promiseUrl} answered HTTP ${doc.status} with JSON (${doc.bytes} bytes)`
      : doc.reachable
        ? `GET ${promiseUrl} answered HTTP ${doc.status} but the body is not JSON`
        : `GET ${promiseUrl} answered HTTP ${doc.status ?? "no response"} (${doc.reason ?? "unreachable"})`,
    published
      ? "a machine-readable refund promise exists at the canonical well-known path"
      : "no refund promise at the canonical path: buyer agents cannot verify your refund terms before paying",
  ));

  // 2. document self-describes with a version
  const version = published ? findString(doc.body_json, ["version", "document_version", "spec_version"]) : null;
  criteria.push(crit(
    "document_versioned",
    published ? Boolean(version) : null,
    published
      ? (version ? `version field present (${String(version).slice(0, 60)})` : "no version field in the document")
      : "not decidable: no published document",
    version
      ? "the promise is versioned, so buyers can pin and re-check the exact terms"
      : "without a version field the terms can change under the buyer's feet with no way to detect it",
  ));

  // 3. scope covers the audited endpoint
  let scopeOk = null;
  let scopeEvidence = "not decidable: no published document";
  if (published) {
    const scope = doc.body_json?.scope;
    const covered = doc.body_json?.covered_endpoints ?? doc.body_json?.endpoints;
    if (scope === "all-endpoints" || scope === "all") {
      scopeOk = true;
      scopeEvidence = `scope=${JSON.stringify(scope).slice(0, 60)} covers every endpoint on the origin`;
    } else if (Array.isArray(covered)) {
      const hit = covered.find((c) => typeof c === "string" && (c === endpointUrl || endpointUrl.startsWith(c)));
      scopeOk = Boolean(hit);
      scopeEvidence = hit
        ? `covered_endpoints includes the audited endpoint (${String(hit).slice(0, 120)})`
        : `covered_endpoints has ${covered.length} entries, none matches ${endpointUrl.slice(0, 120)}`;
    } else {
      scopeOk = false;
      scopeEvidence = "no scope or covered_endpoints field naming the audited endpoint";
    }
  }
  criteria.push(crit(
    "endpoint_in_scope",
    scopeOk,
    scopeEvidence,
    scopeOk
      ? "the promise explicitly covers the endpoint a buyer is about to pay"
      : "the promise does not name this endpoint: a buyer cannot rely on it for this purchase",
  ));

  // 4. refund window declared (sane band: 1..720 hours)
  const windowH = published ? findString(doc.body_json, ["refund_window_hours", "refund_window", "refund_hours"]) : null;
  const windowN = Number(windowH);
  const windowOk = published ? (Number.isFinite(windowN) && windowN >= 1 && windowN <= 720) : null;
  criteria.push(crit(
    "refund_window_declared",
    windowOk,
    published
      ? (Number.isFinite(windowN)
          ? `refund window ${windowN}h ${windowOk ? "" : "- outside the sane 1..720h band"}`
          : "no refund window field in the document")
      : "not decidable: no published document",
    windowOk
      ? "buyers know exactly how long they have to claim a refund"
      : "no sane refund window: agents price delivery risk as certain loss and walk away",
  ));

  // 5. delivery SLA declared
  const slaH = published ? findString(doc.body_json, ["delivery_sla_hours", "delivery_sla", "sla_hours"]) : null;
  const slaN = Number(slaH);
  const slaOk = published ? (Number.isFinite(slaN) && slaN > 0 && slaN <= 720) : null;
  criteria.push(crit(
    "delivery_sla_declared",
    slaOk,
    published
      ? (Number.isFinite(slaN)
          ? `delivery SLA ${slaN}h ${slaOk ? "" : "- outside the sane 1..720h band"}`
          : "no delivery SLA field in the document")
      : "not decidable: no published document",
    slaOk
      ? "buyers know when a non-delivery counts as a broken promise"
      : "no delivery SLA: paid-but-undelivered has no clock, so agents cannot distinguish slow from dead",
  ));

  // 6. dispute contact reachable by a machine
  let contactOk = null;
  let contactEvidence = "not decidable: no published document";
  if (published) {
    const email = findString(doc.body_json, ["email", "contact_email", "dispute_email"]);
    const urlC = findString(doc.body_json, ["url", "contact_url", "dispute_url", "claims_url"]);
    const hasEmail = typeof email === "string" && /\S+@\S+\.\S+/.test(email);
    const hasUrl = typeof urlC === "string" && /^https?:\/\//.test(urlC);
    contactOk = hasEmail || hasUrl;
    contactEvidence = hasEmail
      ? `dispute contact email present (${email.slice(0, 80)})`
      : hasUrl
        ? `dispute contact URL present (${String(urlC).slice(0, 100)})`
        : "no machine-readable dispute contact in the document";
  }
  criteria.push(crit(
    "dispute_contact_present",
    contactOk,
    contactEvidence,
    contactOk
      ? "a buyer agent knows where to send a claim when the promise breaks"
      : "no dispute contact: a broken promise leaves the buyer with nowhere to go, which reads as refund = never",
  ));

  // 7. signature or attestation present (presence only - cryptographic
  // verification of the signature is a separate paid check)
  const sig = published
    ? (findString(doc.body_json, ["signature", "attestation", "signed_by"]) ?? (doc.body_json?.attestation ? "object" : null))
    : null;
  criteria.push(crit(
    "signature_present",
    published ? Boolean(sig) : null,
    published
      ? (sig ? `signature/attestation field present (${String(sig).slice(0, 60)})` : "no signature or attestation field")
      : "not decidable: no published document",
    sig
      ? "the promise carries a signature or attestation, so its origin can be checked"
      : "an unsigned promise is just text: any hijacked server could publish or change it",
  ));

  const decided = criteria.filter((c) => c.ok !== null);
  const passed = decided.filter((c) => c.ok === true);
  const score = decided.length ? Math.round((passed.length / decided.length) * 100) : 0;

  const coreOk = criteria.find((c) => c.id === "promise_published")?.ok
    && criteria.find((c) => c.id === "endpoint_in_scope")?.ok
    && criteria.find((c) => c.id === "refund_window_declared")?.ok
    && criteria.find((c) => c.id === "dispute_contact_present")?.ok;

  // Network-level failure (DNS, timeout, SSRF guard) means absence was NOT
  // verifiable: that is unverifiable, never a fail. A clean HTTP answer (404,
  // non-JSON 200) proves absence and is a fail.
  const networkFailed = !doc.reachable && (doc.reason ?? "").startsWith("fetch failed");
  const verdict = networkFailed || coreOk === null ? "unverifiable" : coreOk ? "pass" : "fail";
  const confidence = networkFailed || coreOk === null ? "low" : "high";

  const headline = verdict === "pass"
    ? `pass (${confidence} confidence, score ${score}/100): ${passed.length}/${decided.length} promise criteria passed - buyer agents can verify your refund terms before paying`
    : verdict === "fail"
      ? `fail (score ${score}/100): ${passed.length}/${decided.length} promise criteria passed - the refund promise is ${published ? "published but incomplete" : "not published where buyer agents look for it"}`
      : `unverifiable (low confidence): the promise URL could not be fetched, so nothing was decided`;

  const notes = verdict === "pass"
    ? `${passed.length}/${decided.length} decided criteria pass: publish nothing else, keep the document versioned and signed.`
    : verdict === "fail"
      ? `Publish a JSON document at /.well-known/x402-refund-promise with: version, scope or covered_endpoints, refund_window_hours, delivery_sla_hours, dispute contact, and a signature. Community anchor: x402-foundation issue #4731 (zero refund conventions in the v1 spec).`
      : doc.reason ?? "the promise URL was unreachable";

  return { verdict, score, confidence, criteria, url: endpointUrl, promise_url: promiseUrl, http_status: doc.status, headline, notes, checked_at: new Date().toISOString() };
}

export const refundPromiseVerdictTool = {
  slug: "x402-refund-promise-verdict",
  path: "/api/x402/x402-refund-promise-verdict",
  method: "GET",
  priceAtomic: 100000,
  priceLabel: "0.10",
  serviceName: "Sipiteno x402 Refund Promise Verdict",
  tags: ["x402", "payments", "apis"],
  description: "Grades whether an x402 seller publishes a machine-readable refund and delivery promise a buyer agent can verify BEFORE paying: a JSON document at /.well-known/x402-refund-promise checked for versioning, endpoint scope, refund window, delivery SLA, dispute contact and signature. Anchor: the x402 v1 spec has zero refund conventions (foundation issue #4731) and buyers carry all delivery risk. Evidence-only, never guessed. $0.10 USDC on Base. Free preview: /api/x402/x402-refund-promise-verdict-preview.",
  params: {
    url: { description: "Absolute https URL of the seller endpoint to audit; its origin is checked for /.well-known/x402-refund-promise." },
    promise_url: { description: "Optional: absolute https URL of the promise document if it lives somewhere other than the origin's /.well-known/x402-refund-promise." },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-gas-verdict" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["pass", "fail", "unverifiable"] },
      score: { type: "integer" },
      confidence: { type: "string", enum: ["high", "low"] },
      criteria: { type: "array", items: { type: "object" } },
      url: { type: "string" }, promise_url: { type: "string" }, http_status: { type: ["integer", "null"] },
      headline: { type: "string" }, notes: { type: "string" }, checked_at: { type: "string" },
    },
    required: ["verdict", "score", "confidence", "criteria", "headline", "notes", "checked_at"],
  },
  outputExample: {
    verdict: "pass", score: 100, confidence: "high",
    criteria: [
      { id: "promise_published", ok: true, evidence: "GET https://seller.com/.well-known/x402-refund-promise answered HTTP 200 with JSON (742 bytes)" },
      { id: "document_versioned", ok: true, evidence: "version field present (1.0)" },
      { id: "endpoint_in_scope", ok: true, evidence: "scope=\"all-endpoints\" covers every endpoint on the origin" },
      { id: "refund_window_declared", ok: true, evidence: "refund window 72h" },
      { id: "delivery_sla_declared", ok: true, evidence: "delivery SLA 24h" },
      { id: "dispute_contact_present", ok: true, evidence: "dispute contact email present (refunds@seller.com)" },
      { id: "signature_present", ok: true, evidence: "signature/attestation field present (ed25519:...)" },
    ],
    headline: "pass (high confidence, score 100/100): 7/7 promise criteria passed - buyer agents can verify your refund terms before paying",
    notes: "7/7 decided criteria pass: publish nothing else, keep the document versioned and signed.",
    checked_at: "2026-12-22T00:00:00.000Z",
  },
  validate(v) {
    const url = String(v.url || "").trim();
    if (!url) return { ok: false, error: "URL_REQUIRED (?url=https://seller.com/api/x402/your-tool)" };
    if (url.length > 500) return { ok: false, error: "URL_TOO_LONG (max 500 chars)" };
    if (!/^https:\/\//i.test(url)) return { ok: false, error: "URL_INVALID - must be an absolute https:// URL of the seller endpoint" };
    try { new URL(url); } catch { return { ok: false, error: "URL_INVALID - could not parse as an absolute URL" }; }
    let promiseUrl;
    const p = String(v.promise_url || "").trim();
    if (p) {
      if (p.length > 500) return { ok: false, error: "PROMISE_URL_TOO_LONG (max 500 chars)" };
      if (!/^https:\/\//i.test(p)) return { ok: false, error: "PROMISE_URL_INVALID - must be an absolute https:// URL" };
      try { new URL(p); } catch { return { ok: false, error: "PROMISE_URL_INVALID - could not parse" }; }
      promiseUrl = p;
    } else {
      promiseUrl = new URL("/.well-known/x402-refund-promise", url).toString();
    }
    return { ok: true, value: { url, promise_url: promiseUrl } };
  },
  async run(q, { fetch: fetchImpl } = {}) {
    const doc = await fetchDoc(q.promise_url, fetchImpl);
    const verdict = refundPromiseVerdict(q, doc, q.promise_url);
    return {
      ok: true,
      result: {
        ...verdict,
        method_note: "one GET to the promise document (SSRF-guarded through every redirect hop); criteria are scored only against that fetched document - a criterion with ok:null was not decidable and is never guessed. The canonical path is /.well-known/x402-refund-promise on the endpoint's origin; promise_url= overrides.",
      },
    };
  },
};
