import assert from "node:assert";
import { auditReviewSchemaHtml, reviewSchemaMismatchTool } from "../api/_lib/x402tools/review-schema-mismatch.mjs";

const ld = (rating, count) => `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","aggregateRating":{"@type":"AggregateRating","ratingValue":"${rating}","reviewCount":"${count}","bestRating":"5"}}</script>`;

let r = auditReviewSchemaHtml(`<html><head>${ld("4.8", "1234")}</head><body><p>4.8 out of 5 from 1,234 reviews</p></body></html>`, "https://example.com/products/widget");
assert.equal(r.verdict, "pass", "matching schema and visible reviews pass");
assert.equal(r.score, 100, "matching page scores 100");
assert.equal(r.signals.schema_rating, 4.8, "schema rating 4.8");
assert.equal(r.signals.visible_review_count, 1234, "visible count 1234");

r = auditReviewSchemaHtml(`<html><head>${ld("4.9", "1200")}</head><body><p>Rated 4.2 out of 5, 310 reviews</p></body></html>`, "https://example.com/products/widget");
assert.equal(r.verdict, "fail", "mismatch fails");
assert.ok(r.issues.some((i) => i.id === "rating_mismatch"), "rating_mismatch present");
assert.ok(r.issues.some((i) => i.id === "count_mismatch"), "count_mismatch present");

r = auditReviewSchemaHtml(`<html><body><p>4.8 out of 5 from 1,234 reviews</p></body></html>`, "https://example.com/products/widget");
assert.equal(r.verdict, "fail", "visible reviews without schema fail");
assert.ok(r.issues.some((i) => i.id === "visible_reviews_no_schema"), "visible_reviews_no_schema present");

r = auditReviewSchemaHtml(`<html><head>${ld("4.8", "1234")}</head><body><p>Buy now</p></body></html>`, "https://example.com/products/widget");
assert.equal(r.verdict, "fail", "schema without visible reviews fails");
assert.ok(r.issues.some((i) => i.id === "schema_without_visible_reviews"), "schema_without_visible_reviews present");

assert.equal(reviewSchemaMismatchTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(reviewSchemaMismatchTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(reviewSchemaMismatchTool.validate({ url: "https://example.com/products/widget" }).ok, true, "public https URL accepted");

const fail = await reviewSchemaMismatchTool.run(
  { url: "https://example.com/products/widget" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

r = auditReviewSchemaHtml(`<html><body><p>Over 60,000 Verified Five Star Reviews</p><footer>© 2026 Reviews</footer></body></html>`, "https://example.com/");
assert.equal(r.signals.visible_review_count, 60000, "five-star verified count parses, year does not win");

r = auditReviewSchemaHtml(`<html><body><footer>© 2026 Reviews</footer></body></html>`, "https://example.com/");
assert.equal(r.signals.visible_review_count, null, "copyright year is not a review count");

console.log("review-schema-mismatch tests pass");
