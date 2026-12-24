// privacy-policy-gdpr-gap ($0.03 proposed): GDPR Art. 13/14 + CCPA/CPRA disclosure-completeness check of a privacy policy.
// Clones the policy-gap scan inside Termageddon / iubenda style privacy compliance suites: fetch the policy
// (given URL, or discovered from the site's homepage links) and check the disclosures a data subject must be told.
// Different job from the live vendor-legal-audit (B2B contract risk: AI training, auto-renewal, arbitration, liability cap).
import { guardedFetch, readCapped, parsePublicUrl, stripTags, UA } from "./clones-shared.mjs";

export const DISCLAIMER = "Keyword and pattern signals about which disclosures appear in the published policy text; not legal advice and not a compliance certification.";
const MAX_BYTES = 3_000_000;

export function validateQuery(q = {}) {
  const raw = String(q.url ?? q.domain ?? "").trim();
  if (!raw) return { ok: false, error: "missing_url", hint: "Provide ?url=https://example.com or a direct privacy policy URL" };
  const p = parsePublicUrl(raw);
  if (!p.ok) return { ok: false, error: p.error, hint: "url must be a public http(s) URL on port 80 or 443 without credentials" };
  const fw = q.framework === undefined || q.framework === "" ? "both" : String(q.framework).toLowerCase();
  if (!["gdpr", "ccpa", "both"].includes(fw)) return { ok: false, error: "invalid_framework", hint: "framework must be gdpr, ccpa or both" };
  return { ok: true, value: { url: p.url.toString(), framework: fw } };
}

// Each check: id, weight, patterns (any match = present), framework.
export const CHECKS = [
  { id: "controller_identity", fw: "gdpr", w: 10, label: "Identity of the controller (company name / who we are)", re: [/data controller/i, /controller (is|of)/i, /(operated|owned) by/i, /(inc|llc|ltd|limited|gmbh|oy|ab|bv|s.?a.?|plc|corporation|corp).?/i, /who we are/i] },
  { id: "controller_contact", fw: "gdpr", w: 8, label: "Contact details of the controller", re: [/[a-z0-9._%+-]+@[a-z0-9.-]+.[a-z]{2,}/i, /contact us/i, /postal address/i, /get in touch/i, /d{4,5} [A-Z][a-z]+,? (usa|uk)/i] },
  { id: "dpo_contact", fw: "gdpr", w: 5, label: "Data protection officer or privacy contact", re: [/data protection officer/i, /dpo/i, /privacy (team|office|officer|policies)/i, /dataprotection@|privacy@|dpo@|compliance@/i] },
  { id: "purposes", fw: "gdpr", w: 8, label: "Purposes of processing", re: [/purpose/i, /how we use/i, /why we (use|collect|process)/i, /what do we do with your (information|data)/i, /we (will )?use your (information|data|personal)/i] },
  { id: "lawful_basis", fw: "gdpr", w: 12, label: "Lawful basis for processing (Art. 6)", re: [/legal basis/i, /lawful basis/i, /legitimate interests?/i, /legal grounds?/i, /article 6/i, /performance of (a|the) contract/i, /legal bases/i] },
  { id: "data_categories", fw: "gdpr", w: 6, label: "Categories of personal data collected", re: [/personal (data|information) (we|that we) collect/i, /information we collect/i, /categories of (personal )?(data|information)/i, /what (data|information) we collect/i, /data we collect/i, /learn information about you/i, /personal information.{0,40}(collect|means)/i, /information about you/i] },
  { id: "recipients_subprocessors", fw: "gdpr", w: 8, label: "Recipients or categories of recipients / subprocessors", re: [/third[- ]part(y|ies)/i, /service providers/i, /sub-?processors?/i, /recipients/i, /share (your|personal)/i, /share your information with others/i, /entities receiving your information/i] },
  { id: "international_transfers", fw: "gdpr", w: 8, label: "International transfers and safeguards", re: [/international(ly)? (data )?transfers?/i, /transfer.{0,40}(outside|third countr|other countries)/i, /standard contractual clauses/i, /sccs?/i, /data privacy framework/i, /adequacy decision/i, /outside the (eea|eu|european)/i, /other countries/i] },
  { id: "retention", fw: "gdpr", w: 10, label: "Retention period or criteria", re: [/retain/i, /retention/i, /how long we (keep|store)/i, /storage period/i, /kept for/i, /keep it long enough/i, /any longer than we need/i, /how long.{0,30}(keep|store)/i] },
  { id: "right_access", fw: "gdpr", w: 4, label: "Right of access", re: [/right (of|to) access/i, /access your (personal )?(data|information)/i, /request a copy/i, /(data )?subject access request/i, /access request/i] },
  { id: "right_rectification", fw: "gdpr", w: 3, label: "Right to rectification", re: [/rectif/i, /correct(ion)? (your|of your|inaccurate)/i, /right to correct/i, /correction to your information/i] },
  { id: "right_erasure", fw: "gdpr", w: 5, label: "Right to erasure", re: [/right to (be forgotten|erasure|delete|deletion)/i, /erase your/i, /delete your (personal )?(data|information)/i, /deletion/i, /have your child.{0,40}information removed/i, /information removed/i] },
  { id: "right_restriction_objection", fw: "gdpr", w: 3, label: "Right to restriction or objection", re: [/restrict(ion)? (the )?processing/i, /right to restrict/i, /right to object/i, /object to (the )?processing/i] },
  { id: "right_portability", fw: "gdpr", w: 3, label: "Right to data portability", re: [/portability/i, /portable (format|copy)/i] },
  { id: "withdraw_consent", fw: "gdpr", w: 3, label: "Right to withdraw consent", re: [/withdraw (your )?consent/i, /withdrawal of consent/i] },
  { id: "supervisory_complaint", fw: "gdpr", w: 4, label: "Right to lodge a complaint with a supervisory authority", re: [/supervisory authority/i, /data protection authority/i, /lodge a complaint/i, /information commissioner/i, /ico/] },
  { id: "ccpa_right_to_know", fw: "ccpa", w: 8, label: "CCPA right to know / access", re: [/right to know/i, /california.{0,80}(access|know)/i] },
  { id: "ccpa_right_to_delete", fw: "ccpa", w: 6, label: "CCPA right to delete", re: [/right to delete/i, /california.{0,80}delet/i] },
  { id: "ccpa_opt_out_sale_share", fw: "ccpa", w: 8, label: "CCPA/CPRA right to opt out of sale or sharing", re: [/do not sell or share/i, /right to opt[- ]out/i, /opt[- ]out of (the )?(sale|sharing)/i, /sale or sharing/i] },
  { id: "ccpa_non_discrimination", fw: "ccpa", w: 4, label: "CCPA non-discrimination", re: [/not discriminate/i, /non-?discrimination/i, /discriminat/i] },
  { id: "ccpa_categories_disclosed", fw: "ccpa", w: 4, label: "CCPA categories of personal information collected/disclosed", re: [/categories of personal information/i, /california consumer privacy act/i, /ccpa/i, /cpra/i, /users in the eu, eea, switzerland,? and california/i] },
];

function snippet(text, re) {
  const m = re.exec(text);
  if (!m) return null;
  return text.slice(Math.max(0, m.index - 60), Math.min(text.length, m.index + m[0].length + 80)).trim();
}

export function auditPolicyText(text, framework = "both") {
  const checks = CHECKS.filter((c) => framework === "both" || c.fw === framework);
  const results = checks.map((c) => {
    let ev = null;
    for (const re of c.re) { ev = snippet(text, new RegExp(re.source, re.flags)); if (ev) break; }
    return { id: c.id, framework: c.fw, label: c.label, present: Boolean(ev), weight: c.w, evidence: ev };
  });
  const total = results.reduce((s, r) => s + r.weight, 0);
  const got = results.filter((r) => r.present).reduce((s, r) => s + r.weight, 0);
  const score = Math.round((got / total) * 100);
  const missing = results.filter((r) => !r.present).map((r) => r.id);
  const critical = ["controller_identity", "lawful_basis", "retention", "right_erasure"].filter((id) => missing.includes(id));
  const verdict = score >= 85 && !critical.length ? "complete" : score >= 60 ? "gaps" : "major_gaps";
  return { score, verdict, checks_total: results.length, checks_present: results.filter((r) => r.present).length, missing, critical_missing: critical, checks: results };
}

async function fetchPage(url, deps) {
  try {
    const { response, finalUrl } = await guardedFetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5" } }, { ...deps, timeoutMs: 10000 });
    const body = await readCapped(response, MAX_BYTES);
    return { status: response.status, finalUrl, contentType: response.headers.get("content-type") || "", html: body.text, truncated: body.truncated };
  } catch (e) { return { error: String(e && e.message || e) }; }
}

const POLICY_LINK = /(privacy|datenschutz|confidentialit|data[-_ ]?protection|privacidad|gdpr)/i;

export function findPolicyLinks(html, baseUrl) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const href = (m[1].match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i) || []).slice(1).find(Boolean);
    if (!href) continue;
    const label = stripTags(m[2]);
    if (!POLICY_LINK.test(href) && !POLICY_LINK.test(label)) continue;
    if (/cookie/i.test(href + label) && !/privacy/i.test(href + label)) continue;
    try {
      const u = new URL(href.replace(/&amp;/g, "&"), baseUrl);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = "";
      const score = (/privacy[-_ ]?(policy|notice|statement)/i.test(href + " " + label) ? 2 : 0) + (new URL(baseUrl).hostname.replace(/^www\./, "") === u.hostname.replace(/^www\./, "") ? 1 : 0);
      out.push({ url: u.toString(), label: label.slice(0, 80), score });
    } catch {}
  }
  return [...new Map(out.map((o) => [o.url, o])).values()].sort((a, b) => b.score - a.score);
}

function pageText(html, contentType) {
  if (/text\/plain/i.test(contentType)) return html.replace(/\s+/g, " ");
  return stripTags(html.replace(/<(nav)\b[\s\S]*?<\/\1>/gi, " "));
}

export async function runPrivacyGap(val, deps = {}) {
  const first = await fetchPage(val.url, deps);
  if (first.error === "host_not_allowed") return { ok: false, status: 400, error: "host_not_allowed", note: "Target resolves to a non-public address; no payment was taken." };
  if (first.error) return { ok: false, status: 424, error: "target_unreachable", details: first.error.slice(0, 160), note: "Could not fetch the URL; no payment was taken." };
  if (first.status >= 400) return { ok: false, status: 424, error: "target_http_" + first.status, note: "Target answered HTTP " + first.status + "; no payment was taken." };
  let policy = first, discoveredFrom = null, candidates = [];
  const attemptsFallback = [];
  let text = pageText(first.html, first.contentType);
  const looksLikePolicy = /privacy/i.test(text.slice(0, 20000)) && /(personal (data|information)|gdpr|data protection)/i.test(text);
  if (!looksLikePolicy) {
    candidates = findPolicyLinks(first.html, first.finalUrl);
    for (const c of candidates.slice(0, 3)) {
      const p = await fetchPage(c.url, deps);
      if (p.error || p.status >= 400) continue;
      const t = pageText(p.html, p.contentType);
      if (/(personal (data|information)|gdpr|data protection|privacy)/i.test(t) && t.length > 1500) { policy = p; text = t; discoveredFrom = first.finalUrl; break; }
    }
    if (!discoveredFrom) {
      const origin = new URL(first.finalUrl).origin;
      for (const fp of ["/privacy", "/privacy-policy", "/legal/privacy", "/privacy.html", "/policies/privacy-policy"]) {
        const u = origin + fp;
        if (candidates.some((c) => c.url === u)) continue;
        const p = await fetchPage(u, deps);
        attemptsFallback.push({ url: u, status: p.error ? p.error : p.status });
        if (p.error || p.status >= 400) continue;
        const t = pageText(p.html, p.contentType);
        if (/privacy/i.test(t) && /(personal (data|information)|gdpr|data protection)/i.test(t) && t.length > 1500) { policy = p; text = t; discoveredFrom = first.finalUrl; break; }
      }
    }
    if (!discoveredFrom) return { ok: false, status: 422, error: "privacy_policy_not_found", details: candidates.length ? "candidate links did not yield a readable policy" : "no privacy link found on the page", note: "No readable privacy policy found; no payment was taken." };
  }
  if (text.length < 800) return { ok: false, status: 422, error: "policy_text_too_short", details: "extracted " + text.length + " chars (page may be JavaScript-rendered)", note: "Policy text too short to audit; no payment was taken." };
  const audit = auditPolicyText(text, val.framework);
  const lastUpdated = (text.match(/(last (updated|modified|revised)|effective( date)?|updated)[:\s]+([A-Z][a-z]+ \d{1,2},? \d{4}|\d{1,2} [A-Z][a-z]+ \d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{2,4})/i) || [])[0] || null;
  return { ok: true, result: {
    input_url: val.url, policy_url: policy.finalUrl, discovered_from: discoveredFrom, fallback_paths_tried: attemptsFallback.length ? attemptsFallback : undefined, framework: val.framework,
    policy_chars: text.length, truncated: policy.truncated, last_updated_text: lastUpdated,
    ...audit, method: "static HTML fetch, no JavaScript rendering; keyword/pattern detection", checked_at: new Date().toISOString(), disclaimer: DISCLAIMER,
  } };
}

export const privacyPolicyGdprGapTool = {
  slug: "privacy-policy-gdpr-gap",
  path: "/api/x402/privacy-policy-gdpr-gap",
  method: "GET",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Privacy Policy GDPR/CCPA Gap Check",
  tags: ["privacy", "gdpr", "ccpa", "compliance", "policy", "vendor-risk", "data-protection"],
  description: "privacy-policy-gdpr-gap: disclosure-gap check of a published privacy policy. Give a policy URL or a site URL (the policy link is discovered) and get which GDPR Art. 13/14 and CCPA disclosures are present or missing, with quoted evidence and a 0-100 score. $0.03 USDC per call on Base/BSC or MPP. Not charged when no readable policy is found.",
  params: {
    url: { description: "Privacy policy URL, or a site URL whose homepage links to the policy" },
    framework: { description: "gdpr, ccpa or both (default)", enum: ["gdpr", "ccpa", "both"] },
  },
  required: ["url"],
  exampleInput: { url: "https://www.mozilla.org/en-US/privacy/" },
  exampleQuery: { url: "https://www.mozilla.org/en-US/privacy/" },
  outputSchema: {
    type: "object",
    properties: {
      policy_url: { type: "string" },
      framework: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["complete", "gaps", "major_gaps"] },
      missing: { type: "array" },
      critical_missing: { type: "array" },
    },
    required: ["policy_url", "framework", "score", "verdict", "missing", "critical_missing"],
  },
  outputExample: { policy_url: "https://www.mozilla.org/en-US/privacy/", framework: "both", score: 82, verdict: "gaps", missing: ["lawful_basis"], critical_missing: ["lawful_basis"] },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runPrivacyGap(q, deps); },
};
