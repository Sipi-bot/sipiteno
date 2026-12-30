// Seller proof claim audit: do the numbers and proof claims on a
// seller's public page carry evidence a buyer agent can check, or are
// they bare assertions? Parses the real served HTML.
// Seller door, adjacent Funnel proof.
// Distinct from store-social-proof-audit (merchant reviews and ratings
// widgets on a store page) and review-schema-mismatch (schema vs
// visible rating): this verdicts seller-side claims such as customer
// counts, revenue, uptime, ratings and "trusted by" against dated,
// sourced, linked evidence on the same page.
// One served HTML page only. It does not follow proof links, verify
// that linked evidence is genuine, or judge whether a claim is true.
// Unable to fetch is never clean and never failing: fetchPublicHtml
// fails closed (424/415, no charge) before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; claims rendered only by client-side scripts may not appear. It checks whether evidence is present and linked on the page, not whether a claim is true or linked evidence is genuine.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function auditSellerProofClaimHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);
  const lower = text.toLowerCase();

  const customerClaim = text.match(/\b([\d,]+(?:\.\d+)?\s*[km]?\+?)\s+(?:customers|users|clients|teams|companies|sellers|merchants|developers)\b/i);
  const revenueClaim = /(?:\$|€|£)\s*[\d,]+(?:\.\d+)?\s*[kmb]?\b[^.]{0,60}?\b(?:revenue|arr|mrr|processed|paid out|sales|gmv)\b/i.test(text)
    || /\b(?:revenue|arr|mrr)\b[^.]{0,60}?(?:\$|€|£)\s*[\d,]+/i.test(text);
  const uptimeClaim = text.match(/\b(99(?:\.\d+)?)\s*%\s*(?:uptime|sla|availability)\b/i);
  const ratingClaim = text.match(/\b([0-5](?:\.\d)?)\s*(?:\/\s*5|out of 5|stars?)\b/i);
  const superlative = /\b(?:#1|number one|the best|world'?s leading|industry[- ]leading|market leader|fastest|most trusted|guaranteed results|100% success)\b/i.test(text);

  const signals = {
    customer_count_claim: customerClaim ? customerClaim[1].replace(/\s+/g, "") : null,
    revenue_claim: revenueClaim,
    uptime_claim_percent: uptimeClaim ? Number(uptimeClaim[1]) : null,
    rating_claim: ratingClaim ? Number(ratingClaim[1]) : null,
    trusted_by_mentioned: /\btrusted by\b/i.test(text),
    testimonial_present: /<blockquote/i.test(src) || /\btestimonials?\b/i.test(text),
    testimonial_attributed: /\b(?:ceo|founder|head of|director|manager|owner|cto|cfo)\b[^.]{0,60}?\bat\b/i.test(text)
      || /[—–-]\s*[A-Z][a-z]+\s+[A-Z][a-z]+,/.test(text),
    dated_evidence: /\b(?:as of|updated|measured|probed|checked|verified)\b[^.]{0,40}?\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+20\d{2}\b/i.test(text)
      || /\b(?:as of|updated|measured|probed|checked|verified)\b[^.]{0,40}?\b20\d{2}-\d{2}-\d{2}\b/i.test(text),
    methodology_mentioned: /\b(?:methodology|how we (?:measure|count|calculate)|source:|sources:|data from)\b/i.test(text),
    proof_link_present: /href\s*=\s*["'][^"']*(?:case[-_ ]?stud|proof|receipt|tx\/|transaction|status|scorecard|benchmark|report)[^"']*["']/i.test(src),
    status_link_present: /href\s*=\s*["'][^"']*status[^"']*["']/i.test(src) || /\bstatus page\b/i.test(text),
    review_source_named: /\b(?:g2|capterra|trustpilot|product hunt|app store|google reviews)\b/i.test(text),
    superlative_unqualified: superlative,
    guarantee_stated: /\b(?:money[- ]back guarantee|no material gap,? no charge|refund if|guarantee)\b/i.test(text),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const anyNumericClaim = signals.customer_count_claim !== null || signals.revenue_claim
    || signals.uptime_claim_percent !== null || signals.rating_claim !== null;

  const issues = [];
  if (anyNumericClaim && !signals.dated_evidence) {
    issues.push({ id: "numeric_claims_undated", severity: "medium", detail: "page makes numeric proof claims but none is dated, so a buyer cannot tell whether the number is current or stale" });
  }
  if (anyNumericClaim && !signals.methodology_mentioned && !signals.proof_link_present) {
    issues.push({ id: "claims_without_evidence", severity: "high", detail: "numeric proof claims appear with no methodology note and no link to proof, a case study, receipt or report a buyer can check" });
  }
  if (signals.revenue_claim && !signals.proof_link_present) {
    issues.push({ id: "revenue_claim_no_proof_link", severity: "high", detail: "revenue, ARR, MRR or processed-volume claim with no linked proof such as a receipt, transaction or dated report" });
  }
  if (signals.uptime_claim_percent !== null && !signals.status_link_present) {
    issues.push({ id: "uptime_without_status_link", severity: "medium", detail: "uptime or SLA percentage claimed but no status page link or wording found to check it against" });
  }
  if (signals.rating_claim !== null && !signals.review_source_named) {
    issues.push({ id: "rating_without_source", severity: "medium", detail: "star rating claimed but no review source named, such as G2, Capterra, Trustpilot or an app store" });
  }
  if (signals.trusted_by_mentioned && !signals.testimonial_present && !signals.proof_link_present) {
    issues.push({ id: "trusted_by_without_names_or_proof", severity: "medium", detail: "trusted-by claim with no testimonial and no proof link on the page, so the names behind it cannot be checked" });
  }
  if (signals.testimonial_present && !signals.testimonial_attributed) {
    issues.push({ id: "testimonial_unattributed", severity: "low", detail: "testimonial present but no named person with a role and company found near it" });
  }
  if (signals.superlative_unqualified) {
    issues.push({ id: "superlative_unqualified", severity: "low", detail: "unqualified superlative such as number one, best or leading found, a claim reviewers and buyer agents discount without a named source" });
  }
  if (!anyNumericClaim && !signals.trusted_by_mentioned && !signals.testimonial_present) {
    issues.push({ id: "no_proof_claims_found", severity: "medium", detail: "no customer count, revenue, uptime, rating, trusted-by or testimonial proof found on the served page, so a buyer agent has nothing to verify" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(?:customers|users|trusted by|uptime|revenue|testimonials?)\b/i);
  return { score, verdict, signals, issues, evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null };
}

export const sellerProofClaimAuditTool = {
  slug: "seller-proof-claim-audit",
  path: "/api/x402/seller-proof-claim-audit",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Seller Proof Check",
  tags: ["seller", "proof", "claims", "audit", "conversion"],
  description:
    "Seller proof claim audit of one public page (max 4 MB, SSRF-guarded): fetches the real page and verdicts whether seller proof claims a buyer agent can check carry evidence, customer or user counts, revenue or processed volume, uptime or SLA percentages, star ratings, trusted-by and testimonials, checked for dated evidence, methodology, proof or case-study links, a status page link, a named review source and testimonial attribution, plus unqualified superlatives, with issues, score and verdict. For x402 and SaaS sellers preparing listings or audits and partner due-diligence agents. Reads one served page only; it does not follow proof links or judge whether a claim is true. $0.03 USDC. Free preview at /api/x402/seller-proof-claim-audit-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one seller page", pattern: "^https?://" } },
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
      customer_count_claim: "10000+", revenue_claim: false,
      uptime_claim_percent: 99.9, rating_claim: null,
      trusted_by_mentioned: true, testimonial_present: false,
      testimonial_attributed: false, dated_evidence: false,
      methodology_mentioned: false, proof_link_present: false,
      status_link_present: false, review_source_named: false,
      superlative_unqualified: false, guarantee_stated: false,
      https_final_url: true,
    },
    issues: [{ id: "claims_without_evidence", severity: "high", detail: "numeric proof claims appear with no methodology note and no link to proof, a case study, receipt or report a buyer can check" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditSellerProofClaimHtml(page.html, page.final_url);
    return { ok: true, result: { url, final_url: page.final_url, http_status: page.http_status, ...audit, checked_at: new Date().toISOString(), disclaimer: DISCLAIMER } };
  },
};
