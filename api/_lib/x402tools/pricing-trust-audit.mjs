// Pricing trust audit: can a first-time buyer tell what they will actually
// pay from one public pricing page? Price and currency visibility, billing
// period, tax note, trial terms, refund or guarantee, cancel terms, setup
// fee clarity and contact-sales-only gating, parsed from the real served HTML.
// Funnel door (Seller adjacent). Distinct from saas-pricing-page-extract,
// which returns extracted fields: this verdicts missing or unclear trust
// terms on the page itself.
// One served HTML page only. It does not follow links to terms, refund or
// checkout pages, start a trial or judge whether the price is fair. Prices
// rendered only by client-side scripts may not appear. Unable to fetch is
// never clean and never failing: fetchPublicHtml fails closed (424/415, no
// charge) before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; prices or terms rendered only by client-side scripts, or stated only on linked terms, refund or checkout pages, may not appear. Not a legal, tax or pricing-advice verdict.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function auditPricingTrustHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);

  const priceMatches = [...text.matchAll(/(?:[$€£]\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:USD|EUR|GBP|USDC)\b)/gi)].map((m) => m[0].trim());
  const uniquePrices = [...new Set(priceMatches)].slice(0, 12);
  const freeTier = /\bfree\s+(?:plan|tier|forever)\b/i.test(text);
  const trial = /\bfree trial\b|\b\d{1,3}[-\s]day trial\b|\btrial\b/i.test(text);
  const subscriptionHint = /\bper month\b|\/\s?mo\b|\bmonthly\b|\bper year\b|\/\s?yr\b|\bannually\b|\bsubscription\b/i.test(text);

  const signals = {
    price_visible: uniquePrices.length > 0,
    price_count: uniquePrices.length,
    free_tier_mentioned: freeTier,
    billing_period_stated: /\bper month\b|\/\s?month\b|\/\s?mo\b|\bper year\b|\/\s?year\b|\/\s?yr\b|\bmonthly\b|\bannually\b|\bone[-\s]time\b|\bper call\b|\bper seat\b|\bper user\b/i.test(text),
    tax_note: /\b(?:excl\.?|excluding|incl\.?|including|plus)\s+(?:vat|tax|taxes)\b|\bvat\s+(?:included|excluded|may apply)\b|\btaxes?\s+(?:included|excluded|may apply|not included)\b|\bbefore (?:any )?tax\b/i.test(text),
    trial_mentioned: trial,
    trial_card_terms: /\bno credit card\b|\bno card required\b|\bcard required\b|\bcredit card required\b/i.test(text),
    refund_or_guarantee: /\bmoney[-\s]back\b|\brefund\b|\bguarantee\b/i.test(text),
    cancel_terms: /\bcancel anytime\b|\bcancel at any time\b|\bcancel(?:lation)?\s+(?:policy|terms)\b|\bno lock[-\s]?in\b|\bno long[-\s]term contract\b/i.test(text),
    setup_fee_mentioned: /\bsetup fee\b|\bonboarding fee\b|\bimplementation fee\b/i.test(text),
    contact_sales_only: /\bcontact (?:us|sales) for pricing\b|\brequest (?:a )?quote\b|\btalk to sales\b/i.test(text),
    faq_present: /\bfrequently asked questions\b|\bfaq\b/i.test(text),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!signals.price_visible && !freeTier) {
    issues.push({ id: "no_price_visible", severity: "high", detail: "no price amount or free tier in the served HTML; a buyer or agent cannot tell what this costs without asking, and script-rendered prices are invisible to crawlers" });
  }
  if (signals.contact_sales_only && !signals.price_visible) {
    issues.push({ id: "contact_sales_only", severity: "medium", detail: "pricing is gated behind contact sales or request a quote with no self-serve price on this page" });
  }
  if (signals.price_visible && !signals.billing_period_stated) {
    issues.push({ id: "no_billing_period", severity: "medium", detail: "prices are shown but no billing period (per month, per year, one-time, per seat or per call) is stated on this page" });
  }
  if (signals.price_visible && !signals.tax_note) {
    issues.push({ id: "no_tax_note", severity: "low", detail: "no tax or VAT note on this page, so the buyer cannot tell whether the shown price is the final amount" });
  }
  if (trial && !signals.trial_card_terms) {
    issues.push({ id: "trial_terms_unclear", severity: "medium", detail: "a trial is mentioned but this page does not say whether a card is required or what happens when the trial ends" });
  }
  if ((signals.price_visible || subscriptionHint) && !signals.refund_or_guarantee) {
    issues.push({ id: "no_refund_or_guarantee", severity: "medium", detail: "no refund, money-back or guarantee wording on this pricing page" });
  }
  if (subscriptionHint && !signals.cancel_terms) {
    issues.push({ id: "no_cancel_terms", severity: "medium", detail: "subscription pricing is shown but no cancel-anytime, cancellation policy or no-lock-in wording appears on this page" });
  }
  if (signals.setup_fee_mentioned && !/\b(?:setup|onboarding|implementation) fee[^.]{0,40}(?:[$€£]\s?\d|\bfree\b|\bwaived\b|\bnone\b)/i.test(text)) {
    issues.push({ id: "setup_fee_amount_unclear", severity: "low", detail: "a setup, onboarding or implementation fee is mentioned without a clear amount, free or waived note nearby" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https, so pricing and signup data would not be encrypted in transit" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(?:cancel anytime|money[-\s]back|no credit card|free trial)\b/i);
  return {
    score,
    verdict,
    signals,
    prices_found: uniquePrices,
    issues,
    evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null,
  };
}

export const pricingTrustAuditTool = {
  slug: "pricing-trust-audit",
  path: "/api/x402/pricing-trust-audit",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Pricing Trust Audit",
  tags: ["saas", "pricing", "cro", "funnel", "trust"],
  description:
    "Pricing trust audit of one public SaaS or product pricing page (max 4 MB, SSRF-guarded): fetches the real page and checks whether a first-time buyer can tell what they will actually pay, covering price and currency visibility, billing period, tax or VAT note, trial and card terms, refund or guarantee, cancel terms, setup fee clarity and contact-sales-only gating, with issues, score and verdict. For SaaS founders, sellers and funnel or CRO agents before paying for traffic or a teardown. Reads one served page only; it does not follow terms or checkout links or start a trial. $0.03 USDC. Free preview at /api/x402/pricing-trust-audit-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one pricing page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://plausible.io/#pricing" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      signals: { type: "object" },
      prices_found: { type: "array" },
      issues: { type: "array" },
    },
    required: ["url", "score", "verdict", "signals", "prices_found", "issues"],
  },
  outputExample: {
    url: "https://plausible.io/#pricing",
    score: 96,
    verdict: "review",
    signals: {
      price_visible: true,
      price_count: 3,
      free_tier_mentioned: false,
      billing_period_stated: true,
      tax_note: false,
      trial_mentioned: true,
      trial_card_terms: true,
      refund_or_guarantee: true,
      cancel_terms: true,
      setup_fee_mentioned: false,
      contact_sales_only: false,
      faq_present: true,
      https_final_url: true,
    },
    prices_found: ["$9", "$19", "$49"],
    issues: [{ id: "no_tax_note", severity: "low", detail: "no tax or VAT note on this page, so the buyer cannot tell whether the shown price is the final amount" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditPricingTrustHtml(page.html, page.final_url);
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
