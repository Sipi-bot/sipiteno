// Checkout trust audit: does one public product, cart or checkout-adjacent
// page show the trust signals a buyer looks for before paying? Payment
// methods, secure-checkout wording, guarantee and returns, shipping clarity,
// support contact, guest checkout, and subscription cancellation terms when
// a subscription offer is present. Funnel door (Merchant adjacent).
// This reads one served HTML page only. It does not enter a real checkout,
// place an order, or judge payment processing. Unable to fetch is never
// clean and never failing: fetchPublicHtml fails closed (424/415, no
// charge) before any verdict is produced.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; trust signals rendered only inside a hosted checkout or by client-side scripts may not appear. Not a payment, legal or platform-policy verdict.";

const PAYMENT_METHODS = [
  { id: "visa", re: /\bvisa\b/i },
  { id: "mastercard", re: /\bmastercard\b/i },
  { id: "amex", re: /\bamerican express\b|\bamex\b/i },
  { id: "paypal", re: /\bpaypal\b/i },
  { id: "apple_pay", re: /\bapple pay\b/i },
  { id: "google_pay", re: /\bgoogle pay\b/i },
  { id: "shop_pay", re: /\bshop pay\b/i },
  { id: "klarna", re: /\bklarna\b/i },
  { id: "afterpay_clearpay", re: /\bafterpay\b|\bclearpay\b/i },
  { id: "stripe", re: /\bstripe\b/i },
  { id: "bank_transfer", re: /\bbank transfer\b|\bwire transfer\b/i },
  { id: "cash_on_delivery", re: /\bcash on delivery\b/i },
];

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function altAndTitleText(html) {
  const parts = [];
  const re = /\b(?:alt|title|aria-label)=["']([^"']{1,200})["']/gi;
  let m;
  while ((m = re.exec(html)) !== null) parts.push(m[1]);
  return parts.join(" ");
}

export function auditCheckoutTrustHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);
  const haystack = `${text} ${altAndTitleText(src)}`;

  const paymentMethods = PAYMENT_METHODS.filter((p) => p.re.test(haystack)).map((p) => p.id);
  const signals = {
    payment_methods_visible: paymentMethods.length > 0,
    secure_checkout_wording: /\b(secure checkout|secure payment|ssl secured|encrypted checkout|safe checkout)\b/i.test(haystack),
    guarantee: /\b(money[- ]back guarantee|\d+[- ]day guarantee|satisfaction guarantee|lifetime guarantee)\b/i.test(haystack),
    returns_clarity: /\b(free returns|easy returns|\d+[- ]day returns|returns? (?:within|policy)|return policy)\b/i.test(haystack),
    shipping_clarity: /\b(free shipping|shipping (?:calculated|from|within)|delivery in \d|ships in \d|estimated delivery)\b/i.test(haystack),
    support_contact: /\b(contact us|customer support|support@|help cent(?:er|re)|live chat)\b/i.test(haystack) || /mailto:/i.test(src),
    guest_checkout: /\b(guest checkout|checkout as guest|no account needed)\b/i.test(haystack),
    subscription_offer: /\b(subscribe (?:and|&) save|subscription|auto[- ]ship|recurring (?:order|delivery|payment))\b/i.test(haystack),
    cancellation_terms: /\b(cancel anytime|cancel at any time|pause or cancel|skip or cancel|no commitment)\b/i.test(haystack),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!signals.payment_methods_visible) {
    issues.push({ id: "no_payment_methods_visible", severity: "high", detail: "no named payment method in page text or image alt/title text; a first-time buyer cannot tell how they would pay" });
  } else if (paymentMethods.length === 1) {
    issues.push({ id: "single_payment_method_visible", severity: "low", detail: `only one payment method named (${paymentMethods[0]}); wallet and local payment options are not shown on this page` });
  }
  if (!signals.secure_checkout_wording) {
    issues.push({ id: "no_secure_checkout_wording", severity: "medium", detail: "no secure checkout or encrypted payment wording near the buy decision" });
  }
  if (!signals.guarantee && !signals.returns_clarity) {
    issues.push({ id: "no_guarantee_or_returns", severity: "high", detail: "neither a guarantee nor returns wording on this page; risk reversal is missing where the buyer decides" });
  } else if (!signals.returns_clarity) {
    issues.push({ id: "guarantee_without_returns_clarity", severity: "low", detail: "guarantee wording present but no returns window or return policy mention on this page" });
  }
  if (!signals.shipping_clarity) {
    issues.push({ id: "no_shipping_clarity", severity: "medium", detail: "no shipping cost, timing or free-shipping threshold wording on this page; surprise shipping cost is a classic checkout exit" });
  }
  if (!signals.support_contact) {
    issues.push({ id: "no_support_contact", severity: "medium", detail: "no contact, support or help route named on this page" });
  }
  if (signals.subscription_offer && !signals.cancellation_terms) {
    issues.push({ id: "subscription_without_cancellation_terms", severity: "high", detail: "subscription or recurring offer present but no cancel-anytime, pause or no-commitment wording on this page" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = haystack.match(/\b(secure checkout|money[- ]back guarantee|free shipping|free returns|cancel anytime|guest checkout)\b/i);
  return {
    score,
    verdict,
    signals,
    payment_methods: paymentMethods,
    issues,
    evidence_snippet: evidenceMatch ? snippet(haystack, haystack.indexOf(evidenceMatch[0])) : null,
  };
}

export const checkoutTrustAuditTool = {
  slug: "checkout-trust-audit",
  path: "/api/x402/checkout-trust-audit",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Checkout Trust Audit",
  tags: ["ecommerce", "checkout", "trust", "cro", "funnel"],
  description:
    "Checkout trust audit of one public product, cart or checkout-adjacent page (max 4 MB, SSRF-guarded): named payment methods, secure-checkout wording, guarantee and returns clarity, shipping clarity, support contact, guest checkout, and subscription cancellation terms when a recurring offer is present, with issues, score and verdict. For merchants and funnel or CRO agents before paying for traffic or a teardown. Reads one served page only; it does not enter a hosted checkout or place an order. $0.03 USDC. Free preview at /api/x402/checkout-trust-audit-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one product, cart or checkout-adjacent page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://mudwtr.com/" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      signals: { type: "object" },
      payment_methods: { type: "array" },
      issues: { type: "array" },
    },
    required: ["url", "score", "verdict", "signals", "payment_methods", "issues"],
  },
  outputExample: {
    url: "https://mudwtr.com/",
    score: 88,
    verdict: "review",
    signals: {
      payment_methods_visible: true,
      secure_checkout_wording: true,
      guarantee: true,
      returns_clarity: false,
      shipping_clarity: true,
      support_contact: true,
      guest_checkout: false,
      subscription_offer: true,
      cancellation_terms: true,
      https_final_url: true,
    },
    payment_methods: ["visa", "mastercard", "paypal", "apple_pay"],
    issues: [{ id: "guarantee_without_returns_clarity", severity: "low", detail: "guarantee wording present but no returns window or return policy mention on this page" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditCheckoutTrustHtml(page.html, page.final_url);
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
