// Store social-proof audit: does one public product/store page show the proof
// its schema claims? Visible rating/review-count/testimonials vs JSON-LD
// AggregateRating, with evidence snippets. Merchant/Funnel door.
// Unable to fetch is never clean and never failing: fetchPublicHtml fails
// closed (424/415, no charge) before any verdict is produced.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; reviews loaded only by client-side scripts may not appear. Not a legal or platform-policy verdict.";

const REVIEW_APPS = [
  { id: "judge_me", re: /judge\.me|jdgm-/i },
  { id: "loox", re: /loox\.io|loox-/i },
  { id: "yotpo", re: /yotpo/i },
  { id: "stamped", re: /stamped\.io|stamped-/i },
  { id: "okendo", re: /okendo/i },
  { id: "trustpilot", re: /trustpilot/i },
  { id: "reviews_io", re: /reviews\.io/i },
  { id: "senja", re: /senja\.io/i },
  { id: "testimonial_to", re: /testimonial\.to/i },
  { id: "shopify_product_reviews", re: /spr-container|shopify-product-reviews/i },
  { id: "woocommerce_reviews", re: /woocommerce-Reviews|commentlist/i },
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

function jsonLdBlocks(html) {
  const blocks = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const items = Array.isArray(parsed) ? parsed : parsed["@graph"] || [parsed];
      for (const it of items) if (it && typeof it === "object") blocks.push(it);
    } catch {
      blocks.push({ __unparseable: true });
    }
  }
  return blocks;
}

function num(v) {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function auditSocialProofHtml(html, now = new Date()) {
  const src = String(html || "");
  const text = stripTags(src);
  const blocks = jsonLdBlocks(src);
  const product = blocks.find((b) => /product/i.test(String(b["@type"] || ""))) || null;
  const agg = (product && product.aggregateRating) || blocks.map((b) => b.aggregateRating).find(Boolean) || null;
  const schema = {
    has_product_schema: Boolean(product),
    unparseable_jsonld: blocks.some((b) => b.__unparseable),
    rating: agg ? num(agg.ratingValue) : null,
    review_count: agg ? num(agg.reviewCount ?? agg.ratingCount) : null,
    review_dates: [],
  };
  const reviews = []
    .concat(product && product.review ? product.review : [])
    .concat(blocks.flatMap((b) => (Array.isArray(b.review) ? b.review : [])));
  for (const r of reviews) {
    const d = r && (r.datePublished || r.dateCreated);
    if (d && !Number.isNaN(Date.parse(d))) schema.review_dates.push(String(d).slice(0, 10));
  }
  schema.review_dates = [...new Set(schema.review_dates)].sort();

  // Visible proof: rating phrases and review counts in rendered text.
  const ratingMatch =
    text.match(/\b([0-5](?:\.\d)?)\s*(?:\/\s*5|out of 5)\b/i) ||
    text.match(/\brated\s+([0-5](?:\.\d)?)\b/i) ||
    text.match(/\b([0-5]\.\d)\s+stars?\b/i);
  const countMatch =
    text.match(/\b([\d,]{1,9})\+?\s+(?:verified\s+)?(?:customer\s+)?(?:reviews|ratings)\b/i) ||
    text.match(/\bbased on\s+([\d,]{1,9})\s+reviews\b/i);
  const visible = {
    rating: ratingMatch ? num(ratingMatch[1]) : null,
    review_count: countMatch ? num(countMatch[1]) : null,
    testimonial_section: /\b(testimonials?|what (?:our )?customers say|customer reviews|verified reviews)\b/i.test(text),
    evidence: ratingMatch ? ratingMatch[0] : countMatch ? countMatch[0] : null,
  };
  const reviewApps = REVIEW_APPS.filter((a) => a.re.test(src)).map((a) => a.id);
  const hasSchemaProof = schema.rating !== null || schema.review_count !== null;
  const hasVisibleProof = visible.rating !== null || visible.review_count !== null || visible.testimonial_section;

  const issues = [];
  if (!hasVisibleProof && !hasSchemaProof && !reviewApps.length) {
    issues.push({ id: "no_social_proof_found", severity: "high", detail: "no visible rating, review count, testimonial section, review app, or AggregateRating schema in the served HTML" });
  }
  if (hasSchemaProof && !hasVisibleProof) {
    issues.push({ id: "schema_without_visible_proof", severity: "high", detail: "AggregateRating schema present but no matching visible rating or review count in page text" });
  }
  if (hasVisibleProof && !hasSchemaProof) {
    issues.push({ id: "visible_proof_without_schema", severity: "medium", detail: "visible rating/reviews present but no AggregateRating schema for search and agent surfaces" });
  }
  if (schema.rating !== null && visible.rating !== null && Math.abs(schema.rating - visible.rating) > 0.3) {
    issues.push({ id: "rating_mismatch", severity: "high", detail: `schema rating ${schema.rating} vs visible rating ${visible.rating}` });
  }
  if (schema.review_count !== null && visible.review_count !== null) {
    const ratio = Math.max(schema.review_count, visible.review_count) / Math.max(1, Math.min(schema.review_count, visible.review_count));
    if (ratio >= 2) {
      issues.push({ id: "review_count_mismatch", severity: "medium", detail: `schema review count ${schema.review_count} vs visible count ${visible.review_count}` });
    }
  }
  if (schema.unparseable_jsonld) {
    issues.push({ id: "unparseable_jsonld", severity: "medium", detail: "at least one application/ld+json block does not parse as JSON" });
  }
  let newestReviewAgeDays = null;
  if (schema.review_dates.length) {
    const newest = Date.parse(schema.review_dates[schema.review_dates.length - 1]);
    newestReviewAgeDays = Math.max(0, Math.round((now.getTime() - newest) / 86400000));
    if (newestReviewAgeDays > 365) {
      issues.push({ id: "stale_schema_reviews", severity: "medium", detail: `newest dated schema review is ${newestReviewAgeDays} days old` });
    }
  } else if (hasSchemaProof) {
    issues.push({ id: "no_dated_schema_reviews", severity: "low", detail: "AggregateRating present but no dated Review entries to judge freshness" });
  }
  if (reviewApps.length && !hasVisibleProof) {
    issues.push({ id: "review_app_without_visible_proof", severity: "low", detail: `review app signals (${reviewApps.join(", ")}) but no rating/count in served HTML; proof may load client-side only` });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 30 : i.severity === "medium" ? 15 : 5;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";
  return {
    score,
    verdict,
    visible,
    schema,
    review_apps: reviewApps,
    newest_review_age_days: newestReviewAgeDays,
    issues,
    evidence_snippet: visible.evidence ? snippet(text, text.indexOf(visible.evidence)) : null,
  };
}

export const storeSocialProofAuditTool = {
  slug: "store-social-proof-audit",
  path: "/api/x402/store-social-proof-audit",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno Social Proof Audit",
  tags: ["ecommerce", "reviews", "social-proof", "cro", "shopify"],
  description:
    "Social-proof audit of one public product or store page (max 4 MB, SSRF-guarded): visible rating, review count and testimonial section vs JSON-LD AggregateRating, rating/count mismatch, stale dated reviews, unparseable JSON-LD, review-app signals (Judge.me, Loox, Yotpo, Stamped, Okendo, Trustpilot and others), issues, score, verdict. For merchants and CRO agents before paying for traffic or a teardown. $0.03 USDC. Free preview at /api/x402/store-social-proof-audit-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one product or store page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://mudwtr.com/" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      visible: { type: "object" },
      schema: { type: "object" },
      review_apps: { type: "array" },
      issues: { type: "array" },
    },
    required: ["url", "score", "verdict", "visible", "schema", "review_apps", "issues"],
  },
  outputExample: {
    url: "https://mudwtr.com/",
    score: 85,
    verdict: "review",
    visible: { rating: 4.8, review_count: 12000, testimonial_section: true, evidence: "4.8/5" },
    schema: { has_product_schema: true, unparseable_jsonld: false, rating: 4.8, review_count: 12000, review_dates: [] },
    review_apps: ["judge_me"],
    newest_review_age_days: null,
    issues: [{ id: "no_dated_schema_reviews", severity: "low", detail: "AggregateRating present but no dated Review entries to judge freshness" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditSocialProofHtml(page.html);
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
