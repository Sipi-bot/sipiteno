import assert from "node:assert";
import { auditSocialProofHtml, storeSocialProofAuditTool } from "../api/_lib/x402tools/store-social-proof-audit.mjs";

const ld = (rating, count, date) => `<script type="application/ld+json">${JSON.stringify({"@type":"Product",aggregateRating:{ratingValue:rating,reviewCount:count},review:date?[{datePublished:date}]:[]})}</script>`;

let r = auditSocialProofHtml(`<html><body>4.8/5 from 120 reviews ${ld(4.8,120,"2026-12-01")}</body></html>`);
assert.ok(!r.issues.some(i=>i.id==="rating_mismatch"), "match no mismatch");

r = auditSocialProofHtml(`<html><body>No reviews here ${ld(4.9,50,"2026-12-01")}</body></html>`);
assert.ok(r.issues.some(i=>i.id==="schema_without_visible_proof"), "schema only");

r = auditSocialProofHtml(`<html><body>3.1/5 ${ld(4.9,50,"2026-12-01")}</body></html>`);
assert.ok(r.issues.some(i=>i.id==="rating_mismatch"), "rating mismatch");

r = auditSocialProofHtml(`<html><body>Plain page</body></html>`);
assert.ok(r.issues.some(i=>i.id==="no_social_proof_found"), "no proof");

r = auditSocialProofHtml(`<html><body>4.5/5 ${ld(4.5,10,"2020-01-01")}</body></html>`, new Date("2026-12-28"));
assert.ok(r.issues.some(i=>i.id==="stale_schema_reviews"), "stale");

assert.ok(storeSocialProofAuditTool.validate({url:"https://169.254.169.254/"}), "metadata IP rejected");

const fail = await storeSocialProofAuditTool.run({url:"https://example.com/"}, {fetchImpl: async()=>{throw new Error("down")}});
assert.equal(fail.ok, false, "fetch fail no verdict");

console.log("store-social-proof-audit tests pass");
