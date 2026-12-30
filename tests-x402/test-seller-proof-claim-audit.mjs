import assert from "node:assert";
import { auditSellerProofClaimHtml, sellerProofClaimAuditTool } from "../api/_lib/x402tools/seller-proof-claim-audit.mjs";

let r = auditSellerProofClaimHtml(`<html><body><p>1,240 customers as of Dec 1, 2026. Methodology: how we count active accounts. 99.9% uptime.</p><a href="/status">Status page</a><p>4.8 out of 5 on G2.</p><blockquote>Great tool. - Jane Smith, CEO at Acme</blockquote><a href="/case-studies/acme">Case study</a></body></html>`, "https://example.com/");
assert.equal(r.verdict, "pass", "good page passes");
assert.equal(r.score, 100, "good page scores 100");

r = auditSellerProofClaimHtml(`<html><body><p>10,000+ users, $2M revenue, 99.99% uptime, 5 stars. Trusted by leaders. #1 and the best.</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "fail", "bare claims fail");
assert.ok(r.issues.some((i) => i.id === "claims_without_evidence"), "claims_without_evidence present");
assert.ok(r.issues.some((i) => i.id === "revenue_claim_no_proof_link"), "revenue_claim_no_proof_link present");

r = auditSellerProofClaimHtml(`<html><body><p>Buy our tool.</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "review", "no-proof page reviews");
assert.ok(r.issues.some((i) => i.id === "no_proof_claims_found"), "no_proof_claims_found present");

r = auditSellerProofClaimHtml(`<html><body><p>500 customers.</p><blockquote>Love it, changed everything.</blockquote></body></html>`, "https://example.com/");
assert.equal(r.verdict, "fail", "vague page fails");
assert.ok(r.issues.some((i) => i.id === "testimonial_unattributed"), "testimonial_unattributed present");

assert.equal(sellerProofClaimAuditTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(sellerProofClaimAuditTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(sellerProofClaimAuditTool.validate({ url: "https://example.com/" }).ok, true, "public https URL accepted");

const fail = await sellerProofClaimAuditTool.run(
  { url: "https://example.com/" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

console.log("seller-proof-claim-audit tests pass");
