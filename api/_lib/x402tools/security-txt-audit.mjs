// security-txt-audit ($0.02 proposed): security.txt (RFC 9116) vulnerability-disclosure readiness audit.
// Clones the manual check security teams do with the securitytxt.org validator / disclose.io guidance:
// does a domain publish a valid security.txt, is it unexpired, who is the contact, is it signed.
import { guardedFetch, readCapped, cleanDomain, UA } from "./clones-shared.mjs";

export const DISCLAIMER = "Deterministic check of the published security.txt against RFC 9116 field rules; not a security assessment of the site. Signals, not guarantees.";
const MAX_BYTES = 256_000;

export function validateQuery(q = {}) {
  const raw = String(q.domain ?? q.url ?? "").trim();
  if (!raw) return { ok: false, error: "missing_domain", hint: "Provide ?domain=example.com" };
  const d = cleanDomain(raw);
  if (!d) return { ok: false, error: "invalid_domain", hint: "domain must be a public DNS name like example.com (no IPs, no private hosts)" };
  return { ok: true, value: { domain: d } };
}

const FIELDS = ["contact", "expires", "encryption", "acknowledgments", "preferred-languages", "canonical", "policy", "hiring", "csaf"];

export function parseSecurityTxt(text) {
  const fields = {};
  const unknown = [];
  let signed = false;
  for (const line0 of String(text).split(/\r?\n/)) {
    const line = line0.trim();
    if (!line) continue;
    if (/^-----BEGIN PGP SIGNED MESSAGE-----/i.test(line) || /^-----BEGIN PGP SIGNATURE-----/i.test(line)) { signed = true; continue; }
    if (line.startsWith("#")) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const k = m[1].toLowerCase();
    if (!FIELDS.includes(k)) { unknown.push(k); continue; }
    (fields[k] ||= []).push(m[2].trim());
  }
  return { fields, unknown: [...new Set(unknown)], signed };
}

function contactKind(c) {
  if (/^mailto:/i.test(c)) return /^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(c) ? "mailto" : "invalid";
  if (/^https:\/\//i.test(c)) return "https";
  if (/^tel:\+?[0-9().\-\s]+$/i.test(c)) return "tel";
  return "invalid";
}

export function auditSecurityTxt(text, { domain, finalUrl, contentType, now = new Date() }) {
  const { fields, unknown, signed } = parseSecurityTxt(text);
  const issues = [];
  const warnings = [];
  const looksHtml = /<html|<body|<!doctype/i.test(text.slice(0, 2000));
  if (looksHtml) issues.push("response_is_html_not_security_txt");
  const contacts = (fields.contact || []).map((c) => ({ value: c, kind: contactKind(c) }));
  if (!contacts.length) issues.push("missing_required_contact");
  else if (contacts.some((c) => c.kind === "invalid")) issues.push("invalid_contact_uri");
  const exp = (fields.expires || [])[0];
  let expires = null, expired = null, daysLeft = null;
  if (!fields.expires) issues.push("missing_required_expires");
  else {
    if (fields.expires.length > 1) issues.push("multiple_expires_fields");
    const t = Date.parse(exp);
    if (!Number.isFinite(t) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i.test(exp)) issues.push("expires_not_rfc3339");
    else {
      expires = new Date(t).toISOString();
      daysLeft = Math.floor((t - now.getTime()) / 86400000);
      expired = t <= now.getTime();
      if (expired) issues.push("expired");
      else if (daysLeft < 30) warnings.push("expires_within_30_days");
      if (t - now.getTime() > 366 * 86400000) warnings.push("expires_more_than_one_year_ahead");
    }
  }
  const canonical = fields.canonical || [];
  if (canonical.length && finalUrl && !canonical.some((c) => c.replace(/\/$/, "") === finalUrl.replace(/\/$/, ""))) warnings.push("canonical_does_not_list_served_url");
  if (contentType && !/^text\/plain/i.test(contentType)) warnings.push("content_type_not_text_plain");
  if (contentType && /^text\/plain/i.test(contentType) && !/charset=utf-8/i.test(contentType)) warnings.push("charset_not_declared_utf8");
  if (!fields.policy) warnings.push("no_policy_field");
  if (!fields["preferred-languages"]) warnings.push("no_preferred_languages_field");
  if (unknown.length) warnings.push("unknown_fields_present");
  let score = 100 - issues.length * 20 - warnings.length * 4;
  score = Math.max(0, Math.min(100, score));
  const verdict = looksHtml || !contacts.length ? "invalid" : issues.length ? "needs_fix" : "valid";
  return {
    verdict, score,
    contacts, expires, expired, days_until_expiry: daysLeft,
    encryption: fields.encryption || [], policy: fields.policy || [], acknowledgments: fields.acknowledgments || [],
    preferred_languages: (fields["preferred-languages"] || [])[0] || null, canonical, hiring: fields.hiring || [],
    pgp_signed: signed, unknown_fields: unknown, issues, warnings,
  };
}

async function tryFetch(url, deps) {
  try {
    const { response, finalUrl } = await guardedFetch(url, { headers: { "User-Agent": UA, Accept: "text/plain, */*" } }, { ...deps, timeoutMs: 8000 });
    const body = await readCapped(response, MAX_BYTES);
    return { status: response.status, finalUrl, contentType: response.headers.get("content-type") || "", text: body.text, truncated: body.truncated };
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
}

export async function runSecurityTxtAudit(val, deps = {}) {
  const attempts = [];
  let found = null, reachable = false, blocked = null;
  for (const path of ["/.well-known/security.txt", "/security.txt"]) {
    const r = await tryFetch("https://" + val.domain + path, deps);
    if (r.error) { attempts.push({ path, error: r.error }); if (r.error === "host_not_allowed") blocked = r.error; continue; }
    reachable = true;
    attempts.push({ path, status: r.status, final_url: r.finalUrl, content_type: r.contentType });
    if (r.status === 200 && r.text.trim()) {
      const a = auditSecurityTxt(r.text, { domain: val.domain, finalUrl: r.finalUrl, contentType: r.contentType, now: deps.now });
      if (a.verdict !== "invalid" || !found) { found = { path, r, a }; }
      if (a.verdict !== "invalid") break;
    }
  }
  if (blocked) return { ok: false, status: 400, error: "host_not_allowed", note: "Target resolves to a non-public address; no payment was taken." };
  if (!reachable) return { ok: false, status: 424, error: "target_unreachable", details: attempts.map((a) => a.error).filter(Boolean).join("; ").slice(0, 160), note: "Domain did not answer over HTTPS; no payment was taken." };
  const base = { domain: val.domain, attempts, checked_at: new Date().toISOString(), disclaimer: DISCLAIMER };
  if (!found) return { ok: true, result: { ...base, present: false, location: null, verdict: "missing", score: 0, issues: ["no_security_txt_published"], warnings: [], charged_note: "A missing file is a completed audit result." } };
  return { ok: true, result: { ...base, present: true, location: found.path, served_url: found.r.finalUrl, content_type: found.r.contentType, truncated: found.r.truncated, ...found.a } };
}

export const securityTxtAuditTool = {
  slug: "security-txt-audit",
  path: "/api/x402/security-txt-audit",
  method: "GET",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno security.txt RFC 9116 Audit",
  tags: ["security", "security.txt", "rfc9116", "vulnerability-disclosure", "vendor-risk", "compliance"],
  description: "security.txt audit by Sipiteno: check whether a domain publishes a valid security.txt (RFC 9116) before an agent reports a vulnerability or scores vendor security hygiene. Probes /.well-known/security.txt then /security.txt and returns present, location, Contact entries, Expires with days left, expired flag, Policy, Encryption, Canonical match, PGP signature, content type, issues and a 0-100 score. $0.02 USDC per call on Base/BSC or MPP. Not charged when the domain does not answer.",
  params: { domain: { description: "Public domain to audit, e.g. google.com (a URL is also accepted)" } },
  required: ["domain"],
  exampleInput: { domain: "google.com" },
  exampleQuery: { domain: "google.com" },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      present: { type: "boolean" },
      verdict: { type: "string", enum: ["valid", "needs_fix", "invalid", "missing"] },
      score: { type: "integer" },
      issues: { type: "array" },
      warnings: { type: "array" },
    },
    required: ["domain", "present", "verdict", "score", "issues", "warnings"],
  },
  outputExample: { domain: "google.com", present: true, location: "/.well-known/security.txt", verdict: "valid", score: 96, days_until_expiry: 200, issues: [], warnings: ["no_policy_field"] },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runSecurityTxtAudit(q, deps); },
};
