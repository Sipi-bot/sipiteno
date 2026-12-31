// Outcome bundle: domain trust + security.txt + legal audit + lookalikes + cookies/GDPR.
import { domainTrustTool } from "./domain-trust.mjs";
import { securityTxtAuditTool } from "./security-txt-audit.mjs";
import { vendorLegalAuditTool } from "./vendor-legal-audit.mjs";
import { lookalikeDomainScanTool } from "./lookalike-domain-scan.mjs";
import { cookieConsentAuditTool } from "./cookie-consent-audit.mjs";
import { privacyPolicyGdprGapTool } from "./privacy-policy-gdpr-gap.mjs";
import net from "node:net";
import { runSub } from "./bundle-run.mjs";
import { parsePublicUrl } from "./net.mjs";

function scoreFrom(checks) {
  let score = 100;
  const red_flags = [];
  const dt = checks.domain_trust;
  if (dt.status !== "ok") { score -= 25; red_flags.push("domain_trust_unavailable"); }
  else if (dt.result.verdict === "block") { score -= 40; red_flags.push("domain_trust_block"); }
  else if (dt.result.verdict === "review") { score -= 15; red_flags.push("domain_trust_review"); }

  const st = checks.security_txt;
  if (st.status !== "ok") { score -= 10; red_flags.push("security_txt_unavailable"); }
  else if (st.result.verdict === "missing" || st.result.present === false) { score -= 8; red_flags.push("security_txt_missing"); }
  else if (st.result.verdict === "invalid" || st.result.verdict === "needs_fix") { score -= 6; red_flags.push("security_txt_" + st.result.verdict); }

  const legal = checks.vendor_legal;
  if (legal.status !== "ok") { score -= 20; red_flags.push("vendor_legal_unavailable"); }
  else {
    const risk = Number(legal.result.risk_score);
    if (Number.isFinite(risk)) score -= Math.min(30, Math.round(risk / 4));
    if (legal.result.verdict === "hold") red_flags.push("vendor_legal_hold");
    if (legal.result.verdict === "review") red_flags.push("vendor_legal_review");
  }

  const look = checks.lookalike;
  if (look.status !== "ok") { score -= 8; red_flags.push("lookalike_unavailable"); }
  else if (look.result.risk === "high") { score -= 20; red_flags.push("lookalike_high"); }
  else if (look.result.risk === "medium") { score -= 8; red_flags.push("lookalike_medium"); }

  const cookie = checks.cookie;
  if (cookie.status !== "ok") { score -= 8; red_flags.push("cookie_audit_unavailable"); }
  else if (cookie.result.verdict === "fail") { score -= 12; red_flags.push("cookie_consent_fail"); }
  else if (cookie.result.verdict === "review") { score -= 6; red_flags.push("cookie_consent_review"); }

  const gdpr = checks.privacy;
  if (gdpr.status === "ok") {
    if (gdpr.result.verdict === "fail" || (gdpr.result.critical_missing && gdpr.result.critical_missing.length)) {
      score -= 10;
      red_flags.push("privacy_policy_gdpr_gap");
    }
  }

  score = Math.max(0, Math.min(100, score));
  let verdict = "allow";
  if (red_flags.includes("domain_trust_unavailable") || red_flags.includes("vendor_legal_unavailable")) verdict = "review";
  if (score < 70) verdict = "review";
  if (score < 40 || red_flags.includes("domain_trust_block")) verdict = "hold";
  return { score, red_flags, verdict };
}

export async function runVendorOnboarding(value, deps = {}) {
  const domain = value.domain;
  const origin = "https://" + domain + "/";
  const [domain_trust, security_txt, vendor_legal, lookalike, cookie, privacy] = await Promise.all([
    runSub(domainTrustTool, { domain }, deps, { timeoutMs: 5000, critical: true }),
    runSub(securityTxtAuditTool, { domain }, deps, { timeoutMs: 5000, critical: false }),
    runSub(vendorLegalAuditTool, { domain }, deps, { timeoutMs: 5000, critical: true }),
    runSub(lookalikeDomainScanTool, { domain, limit: 20 }, deps, { timeoutMs: 5000, critical: false }),
    runSub(cookieConsentAuditTool, { url: origin }, deps, { timeoutMs: 5000, critical: false }),
    runSub(privacyPolicyGdprGapTool, { url: origin }, deps, { timeoutMs: 5000, critical: false }),
  ]);
  const checks = { domain_trust, security_txt, vendor_legal, lookalike, cookie, privacy };
  const scored = scoreFrom(checks);
  if ((domain_trust.status !== "ok" || vendor_legal.status !== "ok") && scored.verdict === "allow") {
    scored.verdict = "review";
  }
  return {
    domain,
    risk_score: scored.score,
    verdict: scored.verdict,
    red_flags: scored.red_flags,
    checks: {
      domain_trust: domain_trust.status === "ok" ? domain_trust.result : { status: domain_trust.status, error: domain_trust.error },
      security_txt: security_txt.status === "ok" ? security_txt.result : { status: security_txt.status, error: security_txt.error },
      vendor_legal: vendor_legal.status === "ok" ? vendor_legal.result : { status: vendor_legal.status, error: vendor_legal.error },
      lookalike: lookalike.status === "ok" ? lookalike.result : { status: lookalike.status, error: lookalike.error },
      cookie: cookie.status === "ok" ? cookie.result : { status: cookie.status, error: cookie.error },
      privacy: privacy.status === "ok" ? privacy.result : { status: privacy.status, error: privacy.error },
    },
    checked_at: new Date().toISOString(),
    note: "Score is a procurement lead, not a legal opinion. Unavailable critical checks keep the verdict at review or hold.",
  };
}

export const bundleVendorOnboardingTool = {
  slug: "bundle-vendor-onboarding",
  path: "/api/x402/bundle-vendor-onboarding",
  priceAtomic: 350000,
  priceLabel: "0.35",
  serviceName: "Sipiteno Vendor Onboarding Bundle",
  tags: ["bundle", "vendor", "domain", "security.txt", "gdpr", "onboarding"],
  description:
    "One call that scores a vendor domain: domain trust, security.txt, public Terms/Privacy/DPA audit, lookalike domains, cookie consent, and privacy-policy GDPR gaps. Returns a 0-100 risk score, verdict, and red flags. $0.35 USDC. Unavailable critical checks never produce an allow verdict.",
  params: { domain: { description: "Vendor domain, e.g. stripe.com" } },
  required: ["domain"],
  exampleQuery: { domain: "stripe.com" },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      risk_score: { type: "integer" },
      verdict: { type: "string", enum: ["allow", "review", "hold"] },
      red_flags: { type: "array" },
      checks: { type: "object" },
      checked_at: { type: "string" },
    },
    required: ["domain", "risk_score", "verdict", "red_flags", "checks", "checked_at"],
  },
  outputExample: {
    domain: "stripe.com",
    risk_score: 72,
    verdict: "review",
    red_flags: ["cookie_consent_review"],
    checks: {},
    checked_at: "2026-12-24T12:00:00.000Z",
  },
  validate(q) {
    const domain = String((q && q.domain) || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!domain || !domain.includes(".") || net.isIP(domain.replace(/^\[|\]$/g, ""))) {
      return { ok: false, error: "invalid_domain", hint: "public domain required, e.g. domain=stripe.com" };
    }
    const parsed = parsePublicUrl("https://" + domain);
    if (!parsed.ok) return { ok: false, error: "invalid_domain", hint: "public domain required, e.g. domain=stripe.com" };
    return { ok: true, value: { domain: parsed.url.hostname.toLowerCase() } };
  },
  async run(value, deps) {
    return { ok: true, result: await runVendorOnboarding(value, deps) };
  },
};
