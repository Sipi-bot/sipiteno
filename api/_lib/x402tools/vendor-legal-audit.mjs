// Vendor Legal Risk & ToS/Privacy/DPA Audit API ($0.50 USDC/call).
// Pay-per-call agentic analog to TermScout / LegalOn vendor legal pre-screening.
// Zero external paid APIs: SSRF-guarded live HTTP fetch, robots.txt check,
// deterministic 10-clause B2B risk engine with quoted evidence, and SHA-256 policy fingerprint.
import crypto from "node:crypto";
import net from "node:net";
import { guardedFetch, parsePublicUrl } from "./net.mjs";
import { UA } from "./common.mjs";
import { decodeEntities, robotsAllows, botWall } from "./page-read.mjs";
import { toAsciiDomain } from "../idn.mjs";

const MAX_BYTES = 260_000;
const HOME_MAX_BYTES = 520_000;
const MAX_POLICY_PAGES = 4;
const PREVIEW_MAX_PAGES = 2;
const FETCH_TIMEOUT_MS = 5_000;
const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const BLOCKED_TLDS = new Set([
  "localhost", "local", "internal", "localdomain", "home", "arpa", "lan", "intranet",
]);

export const DISCLAIMER =
  "Automated clause extraction from public vendor web pages for agent pre-screening; not legal advice.";

const CANDIDATE_PATHS = [
  { kind: "terms", path: "/terms" },
  { kind: "privacy", path: "/privacy" },
  { kind: "terms", path: "/legal/terms" },
  { kind: "privacy", path: "/legal/privacy" },
  { kind: "terms", path: "/tos" },
  { kind: "privacy", path: "/privacypolicy" },
  { kind: "terms", path: "/site/terms" },
  { kind: "privacy", path: "/site/privacy" },
  { kind: "terms", path: "/legal/tos" },
  { kind: "privacy", path: "/privacy-policy" },
  { kind: "terms", path: "/terms-of-service" },
  { kind: "dpa", path: "/dpa" },
  { kind: "dpa", path: "/legal/dpa" },
  { kind: "security", path: "/security" },
];

const NON_LEGAL_PATH_RE = /\/(how-tos?|blog|news|press|careers|jobs|pricing|features|customer-stories|case-studies|changelog|community|forum|events|webinars|copilot|auth|login|signup|register|download|advanced-security|code-security|secret-protection)(?:\/|$)/i;

const LINK_PATTERNS = [
  {
    kind: "dpa",
    pathRe: /\/(dpa|data[-_]?processing|subprocessors?)(?:\/|$)/i,
    labelRe: /\b(dpa|data[-_\s]?processing(\s+(addendum|agreement))?|subprocessors?)\b/i,
  },
  {
    kind: "terms",
    pathRe: /\/(terms|tos|legal\/terms|legal\/tos|terms[-_]?of[-_]?(service|use)|user[-_]?agreement|ssa|msa|site-policy\/github-terms)(?:\/|$)/i,
    labelRe: /\b(terms\s+of\s+(service|use)|terms\s*&\s*privacy|terms\s+and\s+conditions|user\s+agreement|legal\s+terms|master\s+services\s+agreement)\b/i,
  },
  {
    kind: "privacy",
    pathRe: /\/(privacy|privacypolicy|privacy[-_]?policy|privacy[-_]?notice|legal\/privacy|site-policy\/privacy)(?:\/|$)/i,
    labelRe: /\b(privacy\s+(policy|notice|statement)|your\s+privacy)\b/i,
  },
  {
    kind: "security",
    pathRe: /^\/(security|trust|trust-center|compliance|legal)(?:\/|$)/i,
    labelRe: null,
  },
];

function apexDomain(host) {
  const parts = String(host || "").toLowerCase().split(".").filter(Boolean);
  return parts.length >= 2 ? parts.slice(-2).join(".") : parts.join(".");
}

export function normalizeDomain(raw) {
  const ascii = toAsciiDomain(raw);
  const s = String(ascii || raw || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
  if (!s || s.length > 253 || !s.includes(".")) return null;
  if (/[:@\s]/.test(s) || net.isIP(s)) return null;
  const labels = s.split(".");
  if (labels.length < 2) return null;
  if (BLOCKED_TLDS.has(labels[labels.length - 1])) return null;
  if (!labels.every((l) => DOMAIN_LABEL_RE.test(l))) return null;
  return s;
}

function isValidatedValue(q) {
  return Boolean(
    q &&
    (q.mode === "domain" || q.mode === "url") &&
    typeof q.origin === "string" &&
    typeof q.domain === "string" &&
    typeof q.url === "string" &&
    typeof q.includeQuotes === "boolean"
  );
}

export function validateQuery(q = {}) {
  // servePaid / preview call run() with the already-validated object. Re-reading
  // that object as a raw query would treat domain-mode `url=https://vendor` as a
  // single policy page and skip Terms/Privacy/DPA discovery. Re-check domain/url
  // from mode so a forged {mode,url,includeQuotes} object cannot skip SSRF.
  if (isValidatedValue(q)) {
    const include_quotes = q.includeQuotes ? "true" : "false";
    if (q.mode === "url") return validateQuery({ url: q.url, include_quotes });
    return validateQuery({ domain: q.domain, include_quotes });
  }
  const rawUrl = String(q.url || "").trim();
  const rawDomain = String(q.domain || "").trim();
  if (!rawUrl && !rawDomain) {
    return {
      ok: false,
      error: "missing_domain_or_url",
      hint: "Provide either ?domain=stripe.com or ?url=https://stripe.com/legal/ssa",
    };
  }
  const includeQuotes = String(q.include_quotes ?? "true").toLowerCase() !== "false";
  if (rawUrl) {
    const parsed = parsePublicUrl(rawUrl);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error, hint: "url must be a public http(s) URL on default port 80/443" };
    }
    const domain = normalizeDomain(parsed.url.hostname);
    if (!domain) {
      return { ok: false, error: "host_not_allowed", hint: "hostname must be a public domain" };
    }
    return { ok: true, value: { mode: "url", url: parsed.url.toString(), origin: parsed.url.origin, domain, includeQuotes } };
  }
  const domain = normalizeDomain(rawDomain);
  if (!domain) {
    return { ok: false, error: "invalid_domain", hint: "domain must be a valid public domain like stripe.com" };
  }
  const origin = `https://${domain}`;
  return { ok: true, value: { mode: "domain", url: origin, origin, domain, includeQuotes } };
}

export function htmlToPlainText(html) {
  let s = String(html || "");
  s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ");
  s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  s = s.replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ");
  s = s.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ");
  s = s.replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  s = s.replace(/[ \t\r\f\v]+/g, " ").replace(/\n[ \t]*\n+/g, "\n").trim();
  return s;
}

export function extractPolicyLinks(html, baseUrl, targetDomain, extraAllowedDomain = null) {
  const found = [];
  const seen = new Set();
  const allowedDomains = [targetDomain];
  if (extraAllowedDomain && extraAllowedDomain !== targetDomain) allowedDomains.push(extraAllowedDomain);
  const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1].trim();
    const label = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    let abs;
    try { abs = new URL(href, baseUrl); } catch { continue; }
    if (!/^https?:$/.test(abs.protocol)) continue;
    const host = abs.hostname.toLowerCase();
    const hostOk = allowedDomains.some((d) => host === d || host.endsWith("." + d));
    if (!hostOk) continue;
    if (NON_LEGAL_PATH_RE.test(abs.pathname)) continue;
    if (abs.pathname === "/" || abs.pathname === "") continue;
    const key = abs.origin + abs.pathname.replace(/\/+$/, "");
    if (seen.has(key)) continue;
    for (const lp of LINK_PATTERNS) {
      if (lp.pathRe.test(abs.pathname) || (lp.labelRe && lp.labelRe.test(label))) {
        seen.add(key);
        found.push({ kind: lp.kind, url: abs.toString() });
        break;
      }
    }
  }
  const order = { terms: 0, privacy: 1, dpa: 2, security: 3 };
  found.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
  return found;
}

function snippetAround(text, matchIndex, matchLen) {
  const start = Math.max(0, matchIndex - 70);
  const end = Math.min(text.length, matchIndex + matchLen + 110);
  const slice = text.slice(start, end).replace(/\s+/g, " ").trim();
  return (start > 0 ? "..." : "") + slice + (end < text.length ? "..." : "");
}

function firstMatch(text, patterns) {
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return { match: m[0], index: m.index, groups: m };
  }
  return null;
}

export function analyzeLegalClauses(combinedText, includeQuotes = true) {
  const text = String(combinedText || "");
  const clauses = [];
  let risk = 15; // baseline commercial-vendor risk before findings

  // 1. AI model training on customer data
  const aiNoTrain = firstMatch(text, [
    /\b(?:do not|will not|never|shall not)\s+(?:use|train|fine-tune)\b[^.\n]{0,80}\b(?:ai|artificial intelligence|machine learning|llm|foundation|model|models)\b/i,
    /\b(?:opt[-\s]?out|zero data retention)\b[^.\n]{0,70}\b(?:ai|machine learning|model training)\b/i,
  ]);
  const aiTrains = firstMatch(text, [
    /\b(?:train|fine-tune|improve our (?:ai|models|machine learning|algorithms))\b[^.\n]{0,90}\b(?:customer data|user content|your data|inputs|prompts|submissions)\b/i,
    /\b(?:customer data|user content|your data|inputs|prompts)\b[^.\n]{0,90}\b(?:train|machine learning|ai models|model improvement)\b/i,
  ]);
  if (aiNoTrain) {
    risk -= 5;
    clauses.push({
      id: "ai_model_training",
      title: "AI Model Training on Customer Data",
      detected: true,
      severity: "low",
      direction: "positive",
      summary: "Explicit no-training or opt-out commitment detected.",
      evidence: includeQuotes ? snippetAround(text, aiNoTrain.index, aiNoTrain.match.length) : null,
    });
  } else if (aiTrains) {
    risk += 20;
    clauses.push({
      id: "ai_model_training",
      title: "AI Model Training on Customer Data",
      detected: true,
      severity: "high",
      direction: "risk",
      summary: "Language permits using customer/user data to train or improve AI/ML models.",
      evidence: includeQuotes ? snippetAround(text, aiTrains.index, aiTrains.match.length) : null,
    });
  } else {
    clauses.push({
      id: "ai_model_training",
      title: "AI Model Training on Customer Data",
      detected: false,
      severity: "info",
      direction: "neutral",
      summary: "No explicit AI/ML training clause found in fetched pages.",
      evidence: null,
    });
  }

  // 2. Auto-renewal & cancellation lock-in
  const autoRenew = firstMatch(text, [
    /\b(?:automatically renew|auto-?renew(?:s|al|ing)?)\b[^.\n]{0,120}/i,
    /\b(?:written notice|cancel(?:lation)?)\b[^.\n]{0,70}\b(?:30|45|60|90)\s+days\s+(?:prior|before)\b/i,
  ]);
  if (autoRenew) {
    risk += 12;
    clauses.push({
      id: "auto_renewal_lockin",
      title: "Auto-Renewal / Cancellation Notice Lock-In",
      detected: true,
      severity: "medium",
      direction: "risk",
      summary: "Automatic renewal or advance cancellation notice window detected.",
      evidence: includeQuotes ? snippetAround(text, autoRenew.index, autoRenew.match.length) : null,
    });
  } else {
    clauses.push({
      id: "auto_renewal_lockin",
      title: "Auto-Renewal / Cancellation Notice Lock-In",
      detected: false,
      severity: "info",
      direction: "neutral",
      summary: "No auto-renewal lock-in language detected.",
      evidence: null,
    });
  }

  // 3. Unilateral terms modification
  const unilateral = firstMatch(text, [
    /\b(?:modify|change|amend|update|revise)\s+(?:these\s+)?(?:terms|agreement|policy)\s+(?:at any time|without (?:prior )?notice|in our sole discretion)\b/i,
    /\b(?:sole discretion)\b[^.\n]{0,60}\b(?:modify|change|amend|terminate|suspend)\b/i,
  ]);
  if (unilateral) {
    risk += 12;
    clauses.push({
      id: "unilateral_changes",
      title: "Unilateral Terms Modification",
      detected: true,
      severity: "medium",
      direction: "risk",
      summary: "Vendor reserves the right to modify terms unilaterally or at sole discretion.",
      evidence: includeQuotes ? snippetAround(text, unilateral.index, unilateral.match.length) : null,
    });
  } else {
    clauses.push({
      id: "unilateral_changes",
      title: "Unilateral Terms Modification",
      detected: false,
      severity: "info",
      direction: "neutral",
      summary: "No unilateral modification clause detected.",
      evidence: null,
    });
  }

  // 4. Binding arbitration & class-action waiver
  const arb = firstMatch(text, [
    /\b(?:binding arbitration|mandatory arbitration|class[-\s]?action waiver|waive (?:any|your) right to (?:a jury|participate in a class))\b/i,
  ]);
  if (arb) {
    risk += 10;
    clauses.push({
      id: "binding_arbitration",
      title: "Binding Arbitration / Class-Action Waiver",
      detected: true,
      severity: "medium",
      direction: "risk",
      summary: "Mandatory arbitration or class-action waiver detected.",
      evidence: includeQuotes ? snippetAround(text, arb.index, arb.match.length) : null,
    });
  } else {
    clauses.push({
      id: "binding_arbitration",
      title: "Binding Arbitration / Class-Action Waiver",
      detected: false,
      severity: "info",
      direction: "neutral",
      summary: "No binding arbitration or class-action waiver detected.",
      evidence: null,
    });
  }

  // 5. Limitation of liability cap
  const liab = firstMatch(text, [
    /\b(?:aggregate liability|total liability|maximum liability)\b[^.\n]{0,120}\b(?:exceed|greater of|capped at|limited to)\b/i,
    /\b(?:limitation of liability)\b[^.\n]{0,120}/i,
  ]);
  if (liab) {
    risk += 8;
    clauses.push({
      id: "liability_cap",
      title: "Limitation of Liability Cap",
      detected: true,
      severity: "medium",
      direction: "risk",
      summary: "Explicit limitation/cap on vendor liability detected.",
      evidence: includeQuotes ? snippetAround(text, liab.index, liab.match.length) : null,
    });
  } else {
    clauses.push({
      id: "liability_cap",
      title: "Limitation of Liability Cap",
      detected: false,
      severity: "info",
      direction: "neutral",
      summary: "No explicit liability cap language detected.",
      evidence: null,
    });
  }

  // 6. Data retention & deletion rights
  const delRight = firstMatch(text, [
    /\b(?:right to (?:delete|erasure|be forgotten)|delete your (?:data|personal information|account)|data retention)\b/i,
  ]);
  if (delRight) {
    risk -= 5;
    clauses.push({
      id: "data_retention_deletion",
      title: "Data Retention & Deletion Rights",
      detected: true,
      severity: "low",
      direction: "positive",
      summary: "Explicit data retention or deletion/erasure rights documented.",
      evidence: includeQuotes ? snippetAround(text, delRight.index, delRight.match.length) : null,
    });
  } else {
    risk += 8;
    clauses.push({
      id: "data_retention_deletion",
      title: "Data Retention & Deletion Rights",
      detected: false,
      severity: "medium",
      direction: "risk",
      summary: "No explicit data deletion or retention policy found in fetched pages.",
      evidence: null,
    });
  }

  // 7. Subprocessors & third-party data sharing / selling
  const sellsData = firstMatch(text, [
    /\b(?:sell|monetize|share)\s+(?:your\s+)?(?:personal (?:data|information)|customer data)\s+(?:to|with)\s+(?:third parties|advertisers|data brokers)\b/i,
  ]);
  const subproc = firstMatch(text, [
    /\b(?:sub-?processors?|third-party service providers)\b/i,
  ]);
  if (sellsData) {
    risk += 18;
    clauses.push({
      id: "subprocessors_third_party",
      title: "Third-Party Data Sharing / Subprocessors",
      detected: true,
      severity: "high",
      direction: "risk",
      summary: "Broad third-party data sharing or sale language detected.",
      evidence: includeQuotes ? snippetAround(text, sellsData.index, sellsData.match.length) : null,
    });
  } else if (subproc) {
    clauses.push({
      id: "subprocessors_third_party",
      title: "Third-Party Data Sharing / Subprocessors",
      detected: true,
      severity: "low",
      direction: "neutral",
      summary: "Subprocessor or service-provider disclosure present.",
      evidence: includeQuotes ? snippetAround(text, subproc.index, subproc.match.length) : null,
    });
  } else {
    clauses.push({
      id: "subprocessors_third_party",
      title: "Third-Party Data Sharing / Subprocessors",
      detected: false,
      severity: "info",
      direction: "neutral",
      summary: "No subprocessor disclosure found in fetched pages.",
      evidence: null,
    });
  }

  // 8. Governing law & jurisdiction
  const govLaw = firstMatch(text, [
    /\b(?:governed by|construed in accordance with)\s+(?:the\s+)?laws\s+of\s+(?:the\s+)?([A-Z][A-Za-z\s,&]{2,45})/i,
  ]);
  clauses.push({
    id: "governing_law",
    title: "Governing Law & Jurisdiction",
    detected: Boolean(govLaw),
    severity: "info",
    direction: "neutral",
    summary: govLaw ? `Governing law detected: ${govLaw.groups[1].trim().replace(/[.,;]+$/, "")}` : "No governing law clause detected.",
    evidence: govLaw && includeQuotes ? snippetAround(text, govLaw.index, govLaw.match.length) : null,
  });

  // 9. Compliance signals (GDPR, DPA, CCPA, SOC 2, ISO 27001)
  const badges = [];
  if (/\bGDPR\b/i.test(text)) badges.push("GDPR");
  if (/\b(?:Data Processing Addendum|Data Processing Agreement|\bDPA\b)\b/i.test(text)) badges.push("DPA");
  if (/\b(?:CCPA|CPRA)\b/i.test(text)) badges.push("CCPA/CPRA");
  if (/\bSOC\s?2\b/i.test(text)) badges.push("SOC 2");
  if (/\bISO\s?27001\b/i.test(text)) badges.push("ISO 27001");
  if (/\bHIPAA\b/i.test(text)) badges.push("HIPAA");
  if (badges.length >= 2) risk -= 8;
  else if (badges.length === 1) risk -= 4;
  clauses.push({
    id: "compliance_certifications",
    title: "Compliance & Privacy Framework Signals",
    detected: badges.length > 0,
    severity: badges.length > 0 ? "low" : "medium",
    direction: badges.length > 0 ? "positive" : "risk",
    summary: badges.length > 0 ? `Framework signals found: ${badges.join(", ")}` : "No GDPR, DPA, CCPA, SOC 2, or ISO 27001 signals found.",
    evidence: badges.length > 0 ? badges.join(", ") : null,
  });

  // 10. Indemnification
  const indem = firstMatch(text, [
    /\b(?:you (?:agree to )?(?:shall )?(?:indemnify|defend and hold harmless)|customer (?:shall|will) indemnify)\b/i,
  ]);
  if (indem) {
    risk += 10;
    clauses.push({
      id: "indemnification",
      title: "Customer Indemnification Obligation",
      detected: true,
      severity: "medium",
      direction: "risk",
      summary: "Customer indemnification obligation detected.",
      evidence: includeQuotes ? snippetAround(text, indem.index, indem.match.length) : null,
    });
  } else {
    clauses.push({
      id: "indemnification",
      title: "Customer Indemnification Obligation",
      detected: false,
      severity: "info",
      direction: "neutral",
      summary: "No customer indemnification clause detected.",
      evidence: null,
    });
  }

  const riskScore = Math.max(0, Math.min(100, risk));
  const safetyScore = 100 - riskScore;
  const verdict = riskScore >= 65 ? "HIGH_RISK_HOLD" : riskScore >= 35 ? "REVIEW_RECOMMENDED" : "ALLOW_LOW_RISK";
  const redFlags = clauses.filter((c) => c.direction === "risk" && (c.severity === "high" || c.severity === "medium")).map((c) => c.id);

  return { riskScore, safetyScore, verdict, redFlags, complianceBadges: badges, clauses };
}

async function readBoundedText(response, maxBytes) {
  const reader = response.body && response.body.getReader ? response.body.getReader() : null;
  if (!reader) {
    const t = await response.text();
    return t.slice(0, maxBytes);
  }
  const dec = new TextDecoder("utf-8", { fatal: false });
  let out = "", n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    out += dec.decode(value, { stream: true });
    if (n >= maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      break;
    }
  }
  return out;
}

async function safeFetchPage(url, deps, robotsTxt, maxBytes = MAX_BYTES) {
  const u = new URL(url);
  if (robotsTxt && !robotsAllows(robotsTxt, u.pathname + u.search)) {
    return { ok: false, error: "blocked_by_robots_txt" };
  }
  try {
    const g = await guardedFetch(
      url,
      {
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.5",
          "Accept-Language": "en",
        },
        signal: AbortSignal.timeout(deps.timeoutMs || FETCH_TIMEOUT_MS),
      },
      { fetch: deps.fetch || globalThis.fetch, lookup: deps.lookup }
    );
    const r = g.response;
    if (r.status >= 400) return { ok: false, status: r.status, error: `origin_http_${r.status}` };
    const ctype = String(r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (ctype && !/^(text\/|application\/(xhtml\+xml|xml))/.test(ctype)) {
      return { ok: false, status: r.status, error: `unsupported_content_type:${ctype}` };
    }
    const raw = await readBoundedText(r, maxBytes);
    const wall = botWall(r.status, raw, r.headers);
    if (wall.length) return { ok: false, status: r.status, error: "bot_wall_or_block_page", wall };
    const text = ctype === "text/plain" ? raw.trim() : htmlToPlainText(raw);
    if (text.length < 120) return { ok: false, status: r.status, error: "thin_or_empty_page" };
    return {
      ok: true,
      url,
      final_url: g.finalUrl,
      http_status: r.status,
      raw,
      text,
      chars: text.length,
      sha256: crypto.createHash("sha256").update(text).digest("hex"),
    };
  } catch (e) {
    return { ok: false, error: String(e?.message || "fetch_failed").slice(0, 80) };
  }
}

export async function runVendorLegalAudit(val, deps = {}, maxPages = MAX_POLICY_PAGES) {
  let robotsTxt = "";
  try {
    const rr = await guardedFetch(
      `${val.origin}/robots.txt`,
      { headers: { "User-Agent": UA, Accept: "text/plain" }, signal: AbortSignal.timeout(4000) },
      { fetch: deps.fetch || globalThis.fetch, lookup: deps.lookup }
    );
    if (rr.response.status === 200) robotsTxt = await readBoundedText(rr.response, 100_000);
  } catch (e) {
    if (/host_not_allowed|dns_failed|private_ip/.test(String(e?.message || ""))) {
      return { ok: false, status: 424, error: String(e.message), note: "Host cannot be fetched; no payment was taken." };
    }
  }

  const fetched = [];
  const seenUrls = new Set();

  if (val.mode === "url") {
    const page = await safeFetchPage(val.url, deps, robotsTxt);
    if (!page.ok) {
      return {
        ok: false,
        status: 424,
        error: page.error || "policy_page_unreachable",
        note: "The policy URL could not be fetched as readable text, so no payment was taken.",
      };
    }
    fetched.push({ kind: "specified_policy", ...page });
  } else {
    const candidates = [];
    const addCandidate = (kind, url) => {
      const norm = url.replace(/\/+$/, "");
      if (!seenUrls.has(norm)) {
        seenUrls.add(norm);
        candidates.push({ kind, url });
      }
    };
    const home = await safeFetchPage(val.origin, deps, robotsTxt, HOME_MAX_BYTES);
    let effectiveOrigin = val.origin;
    let extraDomain = null;
    if (home.ok) {
      try {
        const finalU = new URL(home.final_url);
        effectiveOrigin = finalU.origin;
        const finalApex = apexDomain(finalU.hostname);
        if (finalApex && finalApex !== val.domain) extraDomain = finalApex;
      } catch {}
      const links = extractPolicyLinks(home.raw, home.final_url, val.domain, extraDomain);
      for (const l of links) addCandidate(l.kind, l.url);
    }
    for (const c of CANDIDATE_PATHS) {
      addCandidate(c.kind, `${effectiveOrigin}${c.path}`);
      if (effectiveOrigin !== val.origin && (c.kind === "terms" || c.kind === "privacy")) {
        addCandidate(c.kind, `${val.origin}${c.path}`);
      }
    }
    // Kind-balanced batch selection: interleave terms, privacy, dpa, then security fallback
    const byKind = { terms: [], privacy: [], dpa: [], security: [] };
    for (const c of candidates) (byKind[c.kind] || byKind.security).push(c);
    const batchLimit = Math.max(8, maxPages * 3);
    const batch = [];
    const maxPerKind = { terms: 4, privacy: 4, dpa: 2, security: 2 };
    const usedPerKind = { terms: 0, privacy: 0, dpa: 0, security: 0 };
    for (let round = 0; round < 4 && batch.length < batchLimit; round++) {
      for (const k of ["terms", "privacy", "dpa", "security"]) {
        if (batch.length >= batchLimit) break;
        if (round === 0 && k === "security" && byKind.terms.length + byKind.privacy.length > 0) continue;
        if (usedPerKind[k] < maxPerKind[k] && byKind[k].length > 0) {
          batch.push(byKind[k].shift());
          usedPerKind[k] += 1;
        }
      }
    }
    const results = await Promise.all(batch.map((c) => safeFetchPage(c.url, deps, robotsTxt).then((r) => ({ kind: c.kind, ...r }))));
    const seenFinal = new Set();
    const okResults = results.filter((r) => {
      if (!r.ok || seenFinal.has(r.final_url)) return false;
      seenFinal.add(r.final_url);
      return true;
    });
    // Pass 1: at most 1 page per core kind (terms, privacy, dpa) for maximum legal coverage
    const pickedUrls = new Set();
    for (const k of ["terms", "privacy", "dpa"]) {
      if (fetched.length >= maxPages) break;
      const match = okResults.find((r) => r.kind === k && !pickedUrls.has(r.final_url));
      if (match) {
        pickedUrls.add(match.final_url);
        fetched.push(match);
      }
    }
    // Pass 2: remaining core pages, then security fallback
    for (const allowSecurity of [false, true]) {
      for (const r of okResults) {
        if (fetched.length >= maxPages) break;
        if (pickedUrls.has(r.final_url)) continue;
        if (!allowSecurity && r.kind === "security") continue;
        pickedUrls.add(r.final_url);
        fetched.push(r);
      }
    }
    if (fetched.length === 0) {
      return {
        ok: false,
        status: 424,
        error: "no_policy_pages_reachable",
        note: "No public Terms, Privacy, or DPA page could be fetched for this domain, so no payment was taken.",
      };
    }
  }

  const combinedText = fetched.map((p) => p.text).join("\n\n");
  const policyFingerprint = crypto.createHash("sha256").update(combinedText).digest("hex");
  const analysis = analyzeLegalClauses(combinedText, val.includeQuotes);

  return {
    ok: true,
    result: {
      domain: val.domain,
      mode: val.mode,
      verdict: analysis.verdict,
      risk_score: analysis.riskScore,
      safety_score: analysis.safetyScore,
      red_flags: analysis.redFlags,
      compliance_badges: analysis.complianceBadges,
      policy_fingerprint: policyFingerprint,
      discovered_policies: fetched.map((p) => ({
        kind: p.kind,
        url: p.url,
        final_url: p.final_url,
        http_status: p.http_status,
        chars: p.chars,
        sha256: p.sha256,
      })),
      clauses: analysis.clauses,
      checked_at: new Date().toISOString(),
      disclaimer: DISCLAIMER,
    },
  };
}

export const vendorLegalAuditTool = {
  slug: "vendor-legal-audit",
  path: "/api/x402/vendor-legal-audit",
  method: "GET",
  priceAtomic: 500000,
  priceLabel: "0.50",
  serviceName: "Sipiteno Vendor Legal & ToS Risk Audit",
  tags: ["legal", "compliance", "tos", "privacy", "dpa", "vendor-risk", "procurement-agents"],
  description:
    "Vendor legal audit by Sipiteno: audit any vendor's public Terms, Privacy Policy and DPA before an AI agent signs up or sends company data. Checks 10 B2B legal risk clauses (AI training, auto-renewal lock-in, unilateral changes, arbitration, liability cap, deletion, subprocessors, governing law, GDPR/SOC2/DPA, indemnity) with quoted evidence, 0-100 risk_score, allow/review/hold verdict, SHA-256 policy_fingerprint. $0.50 USDC on Base/BSC or MPP. Card plan: sipi_ key.",
  params: {
    domain: { description: "Public vendor domain to auto-discover Terms/Privacy/DPA pages, e.g. stripe.com", example: "stripe.com" },
    url: { description: "Optional direct http(s) URL to a specific Terms, Privacy, or DPA page", example: "https://stripe.com/legal/ssa" },
    include_quotes: { description: "Optional boolean ('true' or 'false', default 'true') to include short quoted evidence snippets", example: "true" },
  },
  required: [],
  inputRequiredAnyOf: ["domain", "url"],
  exampleQuery: { domain: "stripe.com" },
  exampleInput: { domain: "stripe.com" },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      mode: { type: "string" },
      verdict: { type: "string" },
      risk_score: { type: "number" },
      safety_score: { type: "number" },
      red_flags: { type: "array" },
      compliance_badges: { type: "array" },
      policy_fingerprint: { type: "string" },
      discovered_policies: { type: "array" },
      clauses: { type: "array" },
    },
    required: ["domain", "verdict", "risk_score", "policy_fingerprint", "clauses"],
  },
  outputExample: {
    domain: "stripe.com",
    mode: "domain",
    verdict: "ALLOW_LOW_RISK",
    risk_score: 12,
    safety_score: 88,
    red_flags: [],
    compliance_badges: ["GDPR"],
    policy_fingerprint: "a".repeat(64),
    discovered_policies: [{ kind: "terms", url: "https://stripe.com/legal", final_url: "https://stripe.com/legal", http_status: 200, chars: 1200, sha256: "b".repeat(64) }],
    clauses: [{ id: "ai_training", status: "pass" }],
  },
  validate(q) {
    return validateQuery(q);
  },
  async run(q, deps = {}) {
    const check = validateQuery(q);
    if (!check.ok) {
      return { ok: false, status: 400, error: check.error, hint: check.hint };
    }
    return runVendorLegalAudit(check.value, deps, MAX_POLICY_PAGES);
  },
};

const PREVIEW_CACHE = new Map();
const PREVIEW_TTL_MS = 60_000;
const PREVIEW_MAX = 300;
export function _clearPreviewCache() { PREVIEW_CACHE.clear(); }

export async function serveVendorLegalPreview(req, res, deps = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  const q = req.query || {};
  const check = validateQuery(q);
  if (!check.ok) {
    return res.status(400).json({ ok: false, preview: true, charged: false, error: check.error, hint: check.hint });
  }
  const v = check.value;
  const cacheKey = `${v.mode}:${v.url}`;
  const hit = PREVIEW_CACHE.get(cacheKey);
  if (hit && Date.now() - hit.at < PREVIEW_TTL_MS) {
    return res.status(hit.status).json({ ...hit.body, cached: true });
  }
  const send = (status, body) => {
    if (PREVIEW_CACHE.size >= PREVIEW_MAX) PREVIEW_CACHE.delete(PREVIEW_CACHE.keys().next().value);
    PREVIEW_CACHE.set(cacheKey, { at: Date.now(), status, body });
    return res.status(status).json(body);
  };
  const out = await runVendorLegalAudit(v, deps, PREVIEW_MAX_PAGES);
  if (!out.ok) {
    return send(out.status || 424, { ok: false, preview: true, charged: false, error: out.error, note: out.note });
  }
  const r = out.result;
  const qs = v.mode === "url" ? `url=${encodeURIComponent(v.url)}` : `domain=${encodeURIComponent(v.domain)}`;
  return send(200, {
    ok: true,
    preview: true,
    charged: false,
    domain: r.domain,
    summary: {
      policies_discovered: r.discovered_policies.length,
      policy_urls: r.discovered_policies.map((p) => p.final_url),
      red_flag_count: r.red_flags.length,
      top_red_flags: r.red_flags.slice(0, 2),
      compliance_badges: r.compliance_badges,
      policy_fingerprint: r.policy_fingerprint,
      verdict: "preview_only — pay $0.50 USDC via x402/MPP for full 10-clause breakdown, quoted evidence snippets, risk_score and ALLOW/REVIEW/HOLD verdict",
    },
    paid_endpoint: `https://sipiteno.com/api/x402/vendor-legal-audit?${qs}`,
    price_usd: "0.50",
    disclaimer: DISCLAIMER,
  });
}
