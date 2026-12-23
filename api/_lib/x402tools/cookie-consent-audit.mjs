// GDPR and ePrivacy pre-consent check of one public HTML page.
import { fetchPublicHtml, validateHttpsUrl } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated pre-consent scan of public HTML and first-response cookies; not legal advice.";

const CMPS = [
  { id: "cookiebot", re: /cookiebot|consent\.cookiebot\.com/i },
  { id: "onetrust", re: /onetrust|cdn\.cookielaw\.org|optanon/i },
  { id: "cookieyes", re: /cookieyes|client_data\/[a-z0-9]+\/script\.js/i },
  { id: "usercentrics", re: /usercentrics|app\.usercentrics\.eu/i },
  { id: "sourcepoint", re: /sourcepoint|cdn\.privacy-mgmt\.com/i },
  { id: "didomi", re: /didomi|sdk\.privacy-center\.org/i },
  { id: "quantcast", re: /quantcast|cmp\.quantcast\.com|__qccmp/i },
  { id: "osano", re: /osano|cmp\.osano\.com/i },
  { id: "complianz", re: /complianz|cmplz_/i },
  { id: "termly", re: /termly|app\.termly\.io/i },
];

const TRACKERS = [
  { id: "google_analytics", re: /google-analytics\.com|googletagmanager\.com\/gtag|gtag\(|GoogleAnalyticsObject/i },
  { id: "google_tag_manager", re: /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]+/i },
  { id: "meta_pixel", re: /connect\.facebook\.net|fbq\(|facebook\.com\/tr/i },
  { id: "posthog", re: /posthog\.com|posthog\.init/i },
  { id: "segment", re: /cdn\.segment\.com|analytics\.js|segment\.io/i },
  { id: "mixpanel", re: /mixpanel\.com|mixpanel\.init/i },
  { id: "hotjar", re: /static\.hotjar\.com|hotjar\.com|_hjSettings/i },
  { id: "hubspot", re: /js\.hs-scripts\.com|js\.hubspot\.com|hs-analytics/i },
  { id: "tiktok", re: /analytics\.tiktok\.com|ttq\.load/i },
  { id: "linkedin_insight", re: /snap\.licdn\.com|linkedin\.com\/px|_linkedin_partner_id/i },
  { id: "clarity", re: /clarity\.ms|clarity\(/i },
];

const CONSENT_COOKIES = /^(cookieconsent|optanonconsent|cookieyes-consent|euconsent-v2|didomi_token|usprivacy|cmapi_cookie_privacy|osano_consentmanager|cmplz_|termly-)/i;
const NON_ESSENTIAL = /^(_ga|_gid|_gat|_gcl_|_fbp|_fbc|fr$|ide$|nid$|_hj|_hp2|mp_|ajs_|hubspotutk|__hstc|__hssc|__hssrc|_ttp|li_|bcookie|bscookie|personalization_id|muc_ads|_clck|_clsk|ph_)/i;

export function classifyCookie(header) {
  const name = String(header || "").split("=")[0].trim();
  if (!name) return { name: "", class: "unknown", header: String(header || "").slice(0, 180) };
  let klass = "unknown";
  if (CONSENT_COOKIES.test(name)) klass = "consent-state";
  else if (NON_ESSENTIAL.test(name)) klass = "non-essential";
  return { name, class: klass, header: String(header).slice(0, 180) };
}

export function auditCookieHtml(html, cookies = []) {
  const src = String(html || "");
  const cmps = CMPS.filter((c) => c.re.test(src)).map((c) => c.id);
  const trackers = TRACKERS.filter((t) => t.re.test(src)).map((t) => t.id);
  const classified = (cookies || []).map(classifyCookie);
  const consentMode = /gtag\(\s*['"]consent['"]|google_tag_data|consent['"]\s*,\s*['"]default['"]/i.test(src);
  const tcf = /__tcfapi|euconsent-v2|__cmp\(/i.test(src);
  const privacy = src.match(/<a\b[^>]*href\s*=\s*["']([^"']*privacy[^"']*)["'][^>]*>/i);
  const issues = [];
  const nonEssential = classified.filter((c) => c.class === "non-essential");
  if (nonEssential.length) {
    issues.push({ id: "non_essential_cookies_before_consent", severity: "high", detail: nonEssential.map((c) => c.name).join(", ") });
  }
  if (trackers.length && !cmps.length) {
    issues.push({ id: "trackers_without_cmp", severity: "high", detail: trackers.join(", ") });
  }
  if (trackers.length && !consentMode && trackers.some((t) => t.startsWith("google"))) {
    issues.push({ id: "google_tags_without_consent_mode", severity: "medium", detail: "Google tags found without Consent Mode signals" });
  }
  if ((trackers.length || nonEssential.length) && !privacy) {
    issues.push({ id: "missing_privacy_policy_link", severity: "medium", detail: "no privacy policy link found in HTML" });
  }
  if (classified.some((c) => c.class === "unknown") && !cmps.length) {
    issues.push({ id: "unknown_cookies_without_cmp", severity: "low", detail: "unclassified cookies set without a detected CMP" });
  }
  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 30 : i.severity === "medium" ? 15 : 5;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";
  return {
    cookies: classified,
    cmps,
    trackers,
    google_consent_mode: consentMode,
    iab_tcf: tcf,
    privacy_policy_url: privacy ? privacy[1] : null,
    issues,
    score,
    verdict,
  };
}

export const cookieConsentAuditTool = {
  slug: "cookie-consent-audit",
  path: "/api/x402/cookie-consent-audit",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Cookie Consent Audit",
  tags: ["gdpr", "eprivacy", "cookies", "consent", "cmp", "compliance"],
  description:
    "GDPR and ePrivacy pre-consent check of one public HTML page (max 4 MB, SSRF-guarded). Reports first-response cookies, CMPs (Cookiebot, OneTrust, CookieYes, Usercentrics, Sourcepoint, Didomi, Quantcast, Osano, Complianz, Termly), trackers, Consent Mode, IAB TCF, privacy link, issues, score, verdict. $0.03 USDC. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one HTML page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://example.com/" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      cookies: { type: "array" },
      cmps: { type: "array" },
      trackers: { type: "array" },
    },
    required: ["url", "score", "verdict", "cookies", "cmps", "trackers"],
  },
  outputExample: {
    url: "https://example.com/",
    score: 100,
    verdict: "pass",
    cookies: [],
    cmps: [],
    trackers: [],
    google_consent_mode: false,
    iab_tcf: false,
    privacy_policy_url: null,
    issues: [],
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditCookieHtml(page.html, page.set_cookie);
    return {
      ok: true,
      result: {
        url,
        final_url: page.final_url,
        http_status: page.http_status,
        ...audit,
        checked_at: new Date().toISOString(),
        disclaimer: DISCLAIMER,
      },
    };
  },
};
