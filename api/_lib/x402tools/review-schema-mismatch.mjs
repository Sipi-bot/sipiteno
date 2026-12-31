// Review schema mismatch: does the structured data on one public product
// page match the reviews a shopper can actually see? JSON-LD and microdata
// aggregateRating / reviewCount parsed from the real served HTML and
// compared with visible rating and review-count text. Merchant door.
// Distinct from a generic structured-data validator: this verdicts the
// mismatch between schema claims and visible proof, which is what loses
// rich results or reads as inflated social proof.
// One served HTML page only. It does not follow review links, render
// client-side widgets, or judge whether reviews are genuine. Unable to
// fetch is never clean and never failing: fetchPublicHtml fails closed
// (424/415, no charge) before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; reviews or schema rendered only by client-side scripts, or stated only on linked pages, may not appear. Not a search-engine or legal verdict.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function num(v) {
  if (v === null || v === undefined) return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function collectAggregate(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const x of node) collectAggregate(x, out); return; }
  const agg = node.aggregateRating;
  if (agg && typeof agg === "object") {
    out.push({ rating: num(agg.ratingValue), count: num(agg.reviewCount ?? agg.ratingCount), best: num(agg.bestRating) });
  }
  if (String(node["@type"] || "").toLowerCase() === "aggregaterating") {
    out.push({ rating: num(node.ratingValue), count: num(node.reviewCount ?? node.ratingCount), best: num(node.bestRating) });
  }
  for (const v of Object.values(node)) collectAggregate(v, out);
}

export function auditReviewSchemaHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);

  const aggregates = [];
  let jsonLdBlocks = 0, jsonLdParseFailures = 0;
  for (const m of src.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    jsonLdBlocks++;
    try { collectAggregate(JSON.parse(m[1].trim()), aggregates); }
    catch { jsonLdParseFailures++; }
  }
  // Microdata fallback
  const microRating = src.match(/itemprop=["']ratingValue["'][^>]*(?:content=["']([\d.]+)["'])?/i);
  const microCount = src.match(/itemprop=["'](?:reviewCount|ratingCount)["'][^>]*(?:content=["']([\d,]+)["'])?/i);
  if (!aggregates.length && (microRating || microCount)) {
    aggregates.push({ rating: num(microRating?.[1]), count: num(microCount?.[1]), best: null, microdata: true });
  }
  const schema = aggregates.find((a) => a.rating !== null || a.count !== null) || null;

  const visibleRatingMatch =
    text.match(/\b([0-5](?:\.\d)?)\s*(?:out of|\/)\s*5\b/i) ||
    text.match(/\brated\s+([0-5](?:\.\d)?)\b/i) ||
    src.match(/aria-label=["'][^"']*?([0-5](?:\.\d)?)\s*(?:out of|\/)\s*5/i);
  // Collect every visible-count candidate. "60,000 Verified Five Star
  // Reviews" must parse (five-star wording between verified and reviews),
  // and a bare year-like number (2026, no comma) must not win over a real
  // comma-formatted count elsewhere on the page, nor count at all when it
  // sits in a copyright line.
  const countCandidates = [];
  for (const re of [
    /\b([\d,]+)\+?\s+(?:verified\s+)?(?:customer\s+)?(?:five[-\s]?star\s+)?reviews?\b/gi,
    /\bbased on\s+([\d,]+)\+?\s+(?:reviews?|ratings?)\b/gi,
  ]) {
    for (const m of text.matchAll(re)) {
      const value = num(m[1]);
      if (value === null) continue;
      const before = text.slice(Math.max(0, m.index - 16), m.index);
      const yearLike = !m[1].includes(",") && value >= 1900 && value <= 2099;
      if (yearLike && /(?:©|\(c\)|copyright)\s*$/i.test(before)) continue;
      countCandidates.push({ value, yearLike, index: m.index });
    }
  }
  countCandidates.sort((a, b) => a.index - b.index);
  const visibleCountCandidate =
    countCandidates.find((c) => !c.yearLike) || countCandidates[0] || null;

  const visibleRating = visibleRatingMatch ? num(visibleRatingMatch[1]) : null;
  const visibleCount = visibleCountCandidate ? visibleCountCandidate.value : null;

  const signals = {
    json_ld_blocks: jsonLdBlocks,
    json_ld_parse_failures: jsonLdParseFailures,
    schema_aggregate_present: Boolean(schema),
    schema_rating: schema ? schema.rating : null,
    schema_review_count: schema ? schema.count : null,
    schema_best_rating: schema ? schema.best : null,
    visible_rating: visibleRating,
    visible_review_count: visibleCount,
    visible_reviews_present: visibleRating !== null || visibleCount !== null || /\b(?:customer reviews|verified reviews|write a review)\b/i.test(text),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!schema && signals.visible_reviews_present) {
    issues.push({ id: "visible_reviews_no_schema", severity: "high", detail: "visible rating or reviews found but no aggregateRating structured data in served HTML, so search engines cannot reliably show review rich results for this page" });
  }
  if (schema && !signals.visible_reviews_present) {
    issues.push({ id: "schema_without_visible_reviews", severity: "high", detail: "aggregateRating structured data present but no visible rating, review count or reviews section found on the served page, which reads as a claim shoppers cannot verify" });
  }
  if (!schema && !signals.visible_reviews_present) {
    issues.push({ id: "no_reviews_or_schema", severity: "medium", detail: "no visible reviews and no aggregateRating structured data found on this page" });
  }
  if (schema && schema.rating === null) {
    issues.push({ id: "schema_rating_missing", severity: "medium", detail: "aggregateRating present without a parseable ratingValue" });
  }
  if (schema && schema.count === null) {
    issues.push({ id: "schema_count_missing", severity: "medium", detail: "aggregateRating present without reviewCount or ratingCount" });
  }
  if (schema && schema.rating !== null && (schema.rating < 0 || schema.rating > (schema.best || 5))) {
    issues.push({ id: "schema_rating_out_of_range", severity: "high", detail: `schema rating ${schema.rating} is outside 0 to ${schema.best || 5}` });
  }
  if (schema && schema.rating !== null && visibleRating !== null && Math.abs(schema.rating - visibleRating) > 0.2) {
    issues.push({ id: "rating_mismatch", severity: "high", detail: `schema rating ${schema.rating} differs from visible rating ${visibleRating} by more than 0.2` });
  }
  if (schema && schema.count !== null && visibleCount !== null && schema.count !== visibleCount) {
    const rel = visibleCount ? Math.abs(schema.count - visibleCount) / visibleCount : 1;
    issues.push({ id: "count_mismatch", severity: rel > 0.1 ? "high" : "low", detail: `schema review count ${schema.count} differs from visible review count ${visibleCount}` });
  }
  if (jsonLdParseFailures > 0) {
    issues.push({ id: "invalid_json_ld", severity: "medium", detail: `${jsonLdParseFailures} JSON-LD block(s) failed to parse in the served HTML` });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(?:reviews?|rated)\b/i);
  return { score, verdict, signals, issues, evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null };
}

export const reviewSchemaMismatchTool = {
  slug: "review-schema-mismatch",
  path: "/api/x402/review-schema-mismatch",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Review Schema Check",
  tags: ["merchant", "reviews", "schema", "seo", "ecommerce"],
  description:
    "Review schema mismatch audit of one public product page (max 4 MB, SSRF-guarded): fetches the real page, parses JSON-LD and microdata aggregateRating and compares schema rating and review count with the rating and count shoppers can see, flagging visible reviews without schema, schema without visible reviews, rating or count mismatch, out-of-range ratings and invalid JSON-LD, with issues, score and verdict. For Shopify and WooCommerce merchants and SEO or CRO agents before rich results are lost. Reads one served page only; it does not follow review links or render client-side widgets. $0.02 USDC. Free preview at /api/x402/review-schema-mismatch-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one product page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://example.com/products/widget" },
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
    url: "https://example.com/products/widget",
    score: 75,
    verdict: "fail",
    signals: {
      json_ld_blocks: 1, json_ld_parse_failures: 0, schema_aggregate_present: true,
      schema_rating: 4.9, schema_review_count: 1200, schema_best_rating: 5,
      visible_rating: 4.2, visible_review_count: 310, visible_reviews_present: true,
      https_final_url: true,
    },
    issues: [{ id: "rating_mismatch", severity: "high", detail: "schema rating 4.9 differs from visible rating 4.2 by more than 0.2" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditReviewSchemaHtml(page.html, page.final_url);
    return { ok: true, result: { url, final_url: page.final_url, http_status: page.http_status, ...audit, checked_at: new Date().toISOString(), disclaimer: DISCLAIMER } };
  },
};
