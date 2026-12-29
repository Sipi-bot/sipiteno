// Subscription recovery readiness: can a subscriber or merchant agent tell
// from one public subscription, billing or help page what happens when a
// recurring payment fails? Failed-payment handling, grace period, retry
// attempts, card update path, customer notification, pause or cancel terms
// and reactivation, parsed from the real served HTML. Merchant door.
// Distinct from the catalog's dunning recovery calculators and retry
// schedule tools, which compute on supplied numbers: this verdicts missing
// or unclear recovery terms on the merchant's real served page, which is
// what turns an involuntary failed payment into a lost subscriber.
// One served HTML page only. It does not follow billing or account links,
// log in, update a card, or judge whether the retry policy is effective.
// Terms rendered only by client-side scripts may not appear. Unable to
// fetch is never clean and never failing: fetchPublicHtml fails closed
// (424/415, no charge) before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; failed-payment, grace or card-update terms rendered only by client-side scripts, or stated only on linked billing, account or terms pages, may not appear. Not a legal or churn verdict.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function auditSubscriptionRecoveryHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);

  const graceMatch = text.match(/\bgrace period[^.]{0,40}\b(\d{1,3})\s?days?\b|\b(\d{1,3})[-\s]day grace period\b/i);
  const retryMatch = text.match(/\b(?:retry|retries|reattempt)[^.]{0,60}\b(\d{1,2})\s?(?:times|attempts)\b|\b(\d{1,2})\s?(?:retry|payment) attempts\b/i);

  const signals = {
    failed_payment_handling_stated: /\b(?:failed|declined|unsuccessful|missed) payment\b|\bpayment (?:fails|failed|is declined|declines)\b|\bcard (?:is )?declined\b|\bif your payment\b/i.test(text),
    grace_period_days: graceMatch ? Number(graceMatch[1] || graceMatch[2]) : null,
    grace_period_stated: /\bgrace period\b/i.test(text),
    retry_attempts_stated: Boolean(retryMatch) || /\bwe (?:will )?retry\b|\bautomatically retry\b|\bretry your (?:card|payment)\b|\bdunning\b/i.test(text),
    retry_attempts_found: retryMatch ? Number(retryMatch[1] || retryMatch[2]) : null,
    payment_update_path_present: /\bupdate (?:your )?(?:card|payment method|payment details|billing details)\b|\bchange (?:your )?(?:card|payment method)\b|\bnew card\b[^.]{0,40}\b(?:account|billing)\b/i.test(text)
      || /href=["'][^"']*(?:billing|payment-method|update-card|card-update)[^"']*["']/i.test(src),
    customer_notification_stated: /\bwe (?:will )?(?:email|notify|contact|remind) you\b[^.]{0,80}\b(?:payment|card|billing|fail)/i.test(text)
      || /\b(?:email|notification|reminder)\b[^.]{0,60}\b(?:failed payment|payment fails|card (?:is )?declined|update your card)\b/i.test(text),
    pause_or_cancel_stated: /\bpause (?:your )?(?:subscription|plan|account)\b|\bcancel (?:your )?(?:subscription|plan|anytime|at any time)\b|\bcancel anytime\b/i.test(text),
    reactivation_stated: /\breactivat(?:e|ion)\b|\brestart your (?:subscription|plan)\b|\bresume your (?:subscription|plan)\b/i.test(text),
    access_during_grace_stated: /\baccess\b[^.]{0,60}\b(?:grace period|until|during)\b|\bkeep (?:your )?access\b|\bservice (?:will be )?(?:paused|suspended|interrupted)\b/i.test(text),
    support_contact_present: /\bcontact (?:us|support)\b|\bsupport@|\bhelp cent(?:er|re)\b|\bbilling support\b/i.test(text),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!signals.failed_payment_handling_stated) {
    issues.push({ id: "no_failed_payment_handling", severity: "high", detail: "no failed, declined or missed payment handling stated in the served HTML; a subscriber cannot tell what happens when a renewal charge fails, and script-rendered terms are invisible to crawlers" });
  }
  if (!signals.payment_update_path_present) {
    issues.push({ id: "no_payment_update_path", severity: "high", detail: "no update card or payment method path found on this page, so a subscriber with a new or expired card has no visible way to fix billing before losing access" });
  }
  if (!signals.grace_period_stated) {
    issues.push({ id: "no_grace_period", severity: "medium", detail: "no grace period stated on this page, so subscribers cannot tell how long they keep access after a failed payment" });
  } else if (signals.grace_period_days === null) {
    issues.push({ id: "grace_period_duration_unclear", severity: "low", detail: "a grace period is mentioned but its length in days is not stated on this page" });
  }
  if (!signals.retry_attempts_stated) {
    issues.push({ id: "no_retry_info", severity: "medium", detail: "no payment retry or reattempt information on this page, so it is unclear whether a temporary decline is retried before cancellation" });
  }
  if (!signals.customer_notification_stated) {
    issues.push({ id: "no_customer_notification", severity: "medium", detail: "no email, notification or reminder about a failed payment stated on this page, so subscribers may only learn of the failure after access stops" });
  }
  if (!signals.pause_or_cancel_stated) {
    issues.push({ id: "no_pause_or_cancel_terms", severity: "low", detail: "no pause or cancel subscription terms on this page, which is the alternative a subscriber looks for when a payment problem cannot be fixed at once" });
  }
  if (!signals.reactivation_stated) {
    issues.push({ id: "no_reactivation_path", severity: "low", detail: "no reactivate, restart or resume subscription path stated on this page for subscribers cancelled after failed payments" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https, so card update and billing details would not be encrypted in transit" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(?:grace period|failed payment|update your card)\b/i);
  return {
    score,
    verdict,
    signals,
    issues,
    evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null,
  };
}

export const subscriptionRecoveryReadinessTool = {
  slug: "subscription-recovery-readiness",
  path: "/api/x402/subscription-recovery-readiness",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Subscription Recovery",
  tags: ["merchant", "subscription", "dunning", "billing", "ecommerce"],
  description:
    "Subscription recovery readiness audit of one public merchant subscription, billing or help page (max 4 MB, SSRF-guarded): fetches the real page and checks whether a subscriber can tell what happens when a recurring payment fails, covering failed-payment handling, grace period, retry attempts, card update path, customer notification, pause or cancel terms and reactivation, with issues, score and verdict. For subscription merchants, Shopify and WooCommerce stores and retention or CRO agents before involuntary churn costs subscribers. Reads one served page only; it does not follow billing or account links, log in or update a card. $0.03 USDC. Free preview at /api/x402/subscription-recovery-readiness-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one subscription, billing or help page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://example.com/subscription/billing" },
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
    url: "https://example.com/subscription/billing",
    score: 96,
    verdict: "review",
    signals: {
      failed_payment_handling_stated: true,
      grace_period_days: 7,
      grace_period_stated: true,
      retry_attempts_stated: true,
      retry_attempts_found: 3,
      payment_update_path_present: true,
      customer_notification_stated: true,
      pause_or_cancel_stated: true,
      reactivation_stated: false,
      access_during_grace_stated: true,
      support_contact_present: true,
      https_final_url: true,
    },
    issues: [{ id: "no_reactivation_path", severity: "low", detail: "no reactivate, restart or resume subscription path stated on this page for subscribers cancelled after failed payments" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditSubscriptionRecoveryHtml(page.html, page.final_url);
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
