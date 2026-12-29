// Affiliate program audit: can a prospective affiliate or partner agent tell
// from one public program page what they would earn and how they would get
// paid? Commission rate, recurring versus one-time, cookie duration, payout
// threshold and method, signup path and program terms, parsed from the real
// served HTML. Merchant door.
// Distinct from the catalog's affiliate commission calculator and fit tools,
// which compute on supplied numbers: this verdicts missing or unclear terms
// on the merchant's real served page, which is what stops affiliates joining.
// One served HTML page only. It does not follow terms or signup links, create
// an account, or judge whether the commission is competitive. Terms rendered
// only by client-side scripts may not appear. Unable to fetch is never clean
// and never failing: fetchPublicHtml fails closed (424/415, no charge)
// before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; commission, cookie or payout terms rendered only by client-side scripts, or stated only on linked terms or signup pages, may not appear. Not a legal or earnings verdict.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function auditAffiliateProgramHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);

  const commissionPercents = [...text.matchAll(/\b(\d{1,3}(?:\.\d+)?)\s?%/g)]
    .filter((m) => {
      const around = text.slice(Math.max(0, m.index - 80), m.index + 80).toLowerCase();
      return /commission|earn|revenue share|revshare|per sale|of (?:every|each|the) sale|recurring/.test(around);
    })
    .map((m) => `${m[1]}%`);
  const flatCommission = /\b(?:earn|commission of|flat)\s+(?:[$€£]\s?\d[\d,]*(?:\.\d{1,2})?)\s+(?:per|for each|on each)\s+(?:sale|signup|sign-up|referral|order|customer)\b/i.test(text);
  const cookieMatch = text.match(/\b(\d{1,3})[-\s]day cookie\b|\bcookie[^.]{0,40}\b(\d{1,3})\s?days?\b/i);
  const cookieDays = cookieMatch ? Number(cookieMatch[1] || cookieMatch[2]) : null;

  const signals = {
    commission_rate_stated: commissionPercents.length > 0 || flatCommission,
    commission_rates_found: [...new Set(commissionPercents)].slice(0, 8),
    flat_commission_stated: flatCommission,
    recurring_stated: /\brecurring commission\b|\brecurring revenue\b|\blifetime commission\b|\bfor the life of the customer\b|\bevery (?:month|payment|renewal)\b[^.]{0,60}\bcommission\b/i.test(text),
    one_time_stated: /\bone[-\s]time commission\b|\bsingle commission\b/i.test(text),
    cookie_duration_days: cookieDays,
    payout_threshold_stated: /\b(?:minimum|threshold|min\.?)\s+(?:payout|payment|balance)\b|\bpayouts?\s+(?:start|begin)\s+at\b|\bpaid out once you (?:reach|earn)\b/i.test(text),
    payout_method_stated: /\bpay(?:out|ment)s?\s+(?:via|through|by)\s+(?:paypal|bank|wise|stripe|usdc|crypto|wire)\b|\bpaid\b[^.]{0,30}\bvia (?:paypal|bank|wise|stripe|usdc|crypto)\b/i.test(text),
    payout_frequency_stated: /\bpaid\s+(?:monthly|weekly|every month|net[-\s]?\d{1,2})\b|\bpayouts?\s+(?:monthly|weekly|every month)\b|\bnet[-\s]?\d{1,2}\s+(?:payout|payment|terms)\b/i.test(text),
    signup_path_present: /href=["'][^"']*(?:affiliate|partner|referral)[^"']*(?:signup|sign-up|register|apply|join)[^"']*["']/i.test(src)
      || /\b(?:join|apply|sign up|register)\b[^<]{0,40}\b(?:affiliate|partner|program)\b/i.test(text)
      || /\b(?:affiliate|partner)\s+(?:signup|sign-up|application|registration)\b/i.test(text),
    terms_present: /\b(?:affiliate|partner|program)\s+(?:terms|agreement|rules|policy)\b|\bterms and conditions\b/i.test(text),
    contact_present: /\bcontact\b|\bsupport@|\baffiliates@|\bpartners@/i.test(text),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!signals.commission_rate_stated) {
    issues.push({ id: "no_commission_rate", severity: "high", detail: "no commission percentage or flat per-sale amount near commission wording in the served HTML; an affiliate cannot tell what joining pays, and script-rendered rates are invisible to crawlers" });
  }
  if (!signals.signup_path_present) {
    issues.push({ id: "no_signup_path", severity: "high", detail: "no affiliate signup, apply or join path found on this page, so an interested partner has no visible next step" });
  }
  if (cookieDays === null) {
    issues.push({ id: "no_cookie_duration", severity: "medium", detail: "no cookie or attribution window duration stated on this page, so affiliates cannot judge how long a referral keeps earning" });
  }
  if (!signals.payout_threshold_stated && !signals.payout_method_stated && !signals.payout_frequency_stated) {
    issues.push({ id: "no_payout_terms", severity: "medium", detail: "no payout threshold, method or frequency on this page, so an affiliate cannot tell when or how earnings are actually paid" });
  } else if (!signals.payout_threshold_stated) {
    issues.push({ id: "no_payout_threshold", severity: "low", detail: "payout method or timing is mentioned but no minimum payout threshold is stated on this page" });
  }
  if (signals.commission_rate_stated && !signals.recurring_stated && !signals.one_time_stated) {
    issues.push({ id: "recurring_unclear", severity: "low", detail: "commission is stated but this page does not say whether it is recurring or one-time, which changes affiliate lifetime value" });
  }
  if (!signals.terms_present) {
    issues.push({ id: "no_program_terms", severity: "low", detail: "no affiliate terms, agreement or program rules wording on this page" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https, so signup and payout details would not be encrypted in transit" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(?:recurring commission|\d{1,3}[-\s]day cookie|minimum payout)\b/i);
  return {
    score,
    verdict,
    signals,
    issues,
    evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null,
  };
}

export const affiliateProgramAuditTool = {
  slug: "affiliate-program-audit",
  path: "/api/x402/affiliate-program-audit",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Affiliate Program Audit",
  tags: ["merchant", "affiliate", "partner", "cro", "ecommerce"],
  description:
    "Affiliate program audit of one public merchant affiliate or partner program page (max 4 MB, SSRF-guarded): fetches the real page and checks whether a prospective affiliate can tell what they would earn and how they would get paid, covering commission rate, recurring versus one-time, cookie duration, payout threshold, method and frequency, signup path and program terms, with issues, score and verdict. For merchants, Shopify and WooCommerce stores and partner or CRO agents before recruiting affiliates. Reads one served page only; it does not follow terms or signup links or create an account. $0.02 USDC. Free preview at /api/x402/affiliate-program-audit-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one affiliate or partner program page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://example.com/affiliates" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      signals: { type: "object" },
      issues: { type: "array" },
    },
    required: ["url", "score", "verdict", "signals", "issues"],
  },
  outputExample: {
    url: "https://example.com/affiliates",
    score: 96,
    verdict: "review",
    signals: {
      commission_rate_stated: true,
      commission_rates_found: ["30%"],
      flat_commission_stated: false,
      recurring_stated: true,
      one_time_stated: false,
      cookie_duration_days: 60,
      payout_threshold_stated: false,
      payout_method_stated: true,
      payout_frequency_stated: true,
      signup_path_present: true,
      terms_present: true,
      contact_present: true,
      https_final_url: true,
    },
    issues: [{ id: "no_payout_threshold", severity: "low", detail: "payout method or timing is mentioned but no minimum payout threshold is stated on this page" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditAffiliateProgramHtml(page.html, page.final_url);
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
