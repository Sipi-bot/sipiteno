// Returns and shipping clarity audit: can a buyer tell, from one public
// page, what delivery costs, how long it takes, and what happens if they
// send the item back? Parses the real served HTML on any platform.
// Merchant door, adjacent Funnel proof.
// Distinct from store-policy: that card queries a Shopify store's agent
// endpoint and quotes answers to six buyer questions. This verdicts the
// clarity of the served page itself for WooCommerce, custom and other
// non-Shopify stores, including delivery estimate, refund timing and
// whether a policy link is even discoverable from the page.
// One served HTML page only. It does not follow policy links, place an
// order, or judge whether the terms are lawful. Unable to fetch is
// never clean and never failing: fetchPublicHtml fails closed
// (424/415, no charge) before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; terms rendered only by client-side scripts, or stated only on linked policy pages, may not appear. Not a legal verdict on the terms themselves.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstNumber(text, patterns) {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return Number(m[1]);
  }
  return null;
}

export function auditReturnsShippingHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);
  const lower = text.toLowerCase();

  const returnWindowDays = firstNumber(lower, [
    /(?:return|refund|exchange)[^.]{0,100}?(\d{1,3})\s*(?:calendar\s*)?days/,
    /(\d{1,3})\s*(?:calendar\s*)?days[^.]{0,60}?(?:to return|for returns|return window|refund)/,
    /(\d{1,3})[- ]day\s+(?:return|refund|money[- ]back)/,
  ]);
  const deliveryMinDays = firstNumber(lower, [
    /(?:delivery|shipping|arrives?|delivered)[^.]{0,80}?(\d{1,2})\s*(?:-|–|to)\s*\d{1,2}\s*business days/,
    /(\d{1,2})\s*(?:-|–|to)\s*\d{1,2}\s*business days/,
  ]);
  const freeShippingThreshold = firstNumber(lower, [
    /free\s+(?:shipping|delivery)[^.]{0,60}?(?:over|above|orders?\s+of)\s*[$€£]?\s*(\d+(?:\.\d+)?)/,
    /orders?\s+(?:over|above)\s*[$€£]\s*(\d+(?:\.\d+)?)[^.]{0,40}?free\s+(?:shipping|delivery)/,
  ]);

  const sellerPaysReturn = /\b(?:free returns|prepaid (?:return )?label|we (?:cover|pay) (?:the )?return shipping|return shipping is (?:free|on us))\b/i.test(text);
  const buyerPaysReturn = /\b(?:return shipping (?:costs? )?(?:is|are) (?:your|the customer'?s) responsibility|you (?:pay|are responsible for) return shipping|customer pays return shipping|return postage is not refunded)\b/i.test(text);

  const signals = {
    returns_mentioned: /\b(?:returns?|refunds?|money[- ]back)\b/i.test(text),
    returns_not_accepted_stated: /\b(?:all sales (?:are )?final|no returns|we do not accept returns|non[- ]refundable)\b/i.test(text),
    return_window_days: returnWindowDays,
    return_shipping_bearer: sellerPaysReturn ? "seller" : buyerPaysReturn ? "buyer" : null,
    refund_timing_stated: /\brefund[^.]{0,80}?(?:within\s+\d+\s*(?:business\s*)?days|processed in|takes?\s+\d+)/i.test(text),
    refund_method_stated: /\brefund(?:ed)?\s+(?:to|via)\s+(?:your\s+)?(?:original payment|payment method|card|bank|paypal)/i.test(text),
    exchanges_mentioned: /\bexchanges?\b/i.test(text),
    damaged_or_defective_mentioned: /\b(?:damaged|defective|faulty|wrong item)\b/i.test(text),
    shipping_cost_info: /\b(?:free\s+(?:shipping|delivery)|shipping\s+(?:costs?|is|from|fee)|flat[- ]rate shipping|calculated at checkout|delivery charge)\b/i.test(text),
    free_shipping_threshold: freeShippingThreshold,
    delivery_estimate_stated: deliveryMinDays !== null || /\b(?:delivered within|delivery in|ships? within)\s+\d+\s*(?:business\s*)?days\b/i.test(text),
    delivery_min_business_days: deliveryMinDays,
    international_shipping_mentioned: /\b(?:international shipping|ship(?:s|ping)? worldwide|we ship to|duties and taxes|customs)\b/i.test(text),
    policy_link_present: /href\s*=\s*["'][^"']*(?:returns?|refunds?|shipping|delivery)[^"']*["']/i.test(src),
    support_contact_present: /\b(?:contact us|support@|help@|returns@)\b/i.test(text) || /href\s*=\s*["']mailto:/i.test(src),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!signals.returns_mentioned) {
    issues.push({ id: "no_returns_policy_mentioned", severity: "high", detail: "no returns or refunds wording found on the served page, so a buyer cannot tell whether sending an item back is possible" });
  }
  if (signals.returns_not_accepted_stated) {
    issues.push({ id: "returns_not_accepted_stated", severity: "medium", detail: "page states returns are not accepted or all sales are final, clear but a known conversion drag worth a deliberate decision" });
  }
  if (signals.returns_mentioned && !signals.returns_not_accepted_stated && signals.return_window_days === null) {
    issues.push({ id: "no_return_window", severity: "medium", detail: "returns are mentioned but no window in days is stated on this page" });
  }
  if (signals.returns_mentioned && !signals.returns_not_accepted_stated && !signals.return_shipping_bearer) {
    issues.push({ id: "return_shipping_cost_unclear", severity: "medium", detail: "page does not say who pays for return shipping, free returns, prepaid label or buyer-paid" });
  }
  if (signals.returns_mentioned && !signals.refund_timing_stated) {
    issues.push({ id: "no_refund_timing", severity: "low", detail: "no refund processing time stated, a common source of where-is-my-refund support tickets" });
  }
  if (!signals.shipping_cost_info) {
    issues.push({ id: "no_shipping_cost_info", severity: "high", detail: "no shipping cost, free-shipping threshold or calculated-at-checkout wording found on the served page" });
  }
  if (!signals.delivery_estimate_stated) {
    issues.push({ id: "no_delivery_estimate", severity: "medium", detail: "no delivery time estimate in days stated on this page" });
  }
  if (!signals.policy_link_present) {
    issues.push({ id: "no_policy_link", severity: "medium", detail: "no link to a returns, refund, shipping or delivery policy page found in the served HTML" });
  }
  if (!signals.international_shipping_mentioned) {
    issues.push({ id: "no_international_info", severity: "low", detail: "no international shipping, worldwide or duties wording found, unclear whether buyers abroad are served" });
  }
  if (!signals.support_contact_present) {
    issues.push({ id: "no_support_contact", severity: "low", detail: "no support contact wording or mailto link found for returns questions" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(?:returns?|refunds?|free shipping|delivery)\b/i);
  return { score, verdict, signals, issues, evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null };
}

export const returnsShippingClarityTool = {
  slug: "returns-shipping-clarity",
  path: "/api/x402/returns-shipping-clarity",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Returns Shipping Check",
  tags: ["merchant", "ecommerce", "returns", "shipping", "conversion"],
  description:
    "Returns and shipping clarity audit of one public page (max 4 MB, SSRF-guarded): fetches the real page on any platform and verdicts whether a buyer can tell the return window in days, who pays return shipping, refund timing and method, exchanges and damaged-item handling, shipping cost or free-shipping threshold, delivery estimate, international and duties wording, and whether a policy link is discoverable, with issues, score and verdict. For WooCommerce, custom and other non-Shopify merchants and CRO agents; store-policy covers Shopify agent-endpoint extraction instead. Reads one served page only; it does not follow policy links or place an order. $0.02 USDC. Free preview at /api/x402/returns-shipping-clarity-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one store page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://example.com/" },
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
    url: "https://example.com/",
    score: 51,
    verdict: "fail",
    signals: {
      returns_mentioned: true, returns_not_accepted_stated: false,
      return_window_days: 30, return_shipping_bearer: null,
      refund_timing_stated: false, refund_method_stated: false,
      exchanges_mentioned: false, damaged_or_defective_mentioned: false,
      shipping_cost_info: false, free_shipping_threshold: null,
      delivery_estimate_stated: false, delivery_min_business_days: null,
      international_shipping_mentioned: false, policy_link_present: true,
      support_contact_present: true, https_final_url: true,
    },
    issues: [{ id: "no_shipping_cost_info", severity: "high", detail: "no shipping cost, free-shipping threshold or calculated-at-checkout wording found on the served page" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditReturnsShippingHtml(page.html, page.final_url);
    return { ok: true, result: { url, final_url: page.final_url, http_status: page.http_status, ...audit, checked_at: new Date().toISOString(), disclaimer: DISCLAIMER } };
  },
};
