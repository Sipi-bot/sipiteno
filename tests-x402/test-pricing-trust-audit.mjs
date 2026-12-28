import assert from "node:assert";
import { auditPricingTrustHtml, pricingTrustAuditTool } from "../api/_lib/x402tools/pricing-trust-audit.mjs";

const transparent = `<html><body><h1>Pricing</h1>
  <p>Starter $9 per month, Pro $19 per month, prices excluding VAT.</p>
  <p>14-day free trial, no credit card required. 30-day money-back guarantee.</p>
  <p>Cancel anytime. Setup fee: none.</p>
  <h2>Frequently asked questions</h2></body></html>`;
let r = auditPricingTrustHtml(transparent, "https://example.com/pricing");
assert.equal(r.verdict, "pass", "transparent pricing page passes");
assert.equal(r.score, 100, "transparent pricing page scores 100");
assert.equal(r.issues.length, 0, "transparent pricing page has no issues");

r = auditPricingTrustHtml(`<html><body><h1>Enterprise</h1><p>Contact sales for pricing.</p></body></html>`, "https://example.com/pricing");
assert.equal(r.verdict, "fail", "contact-sales-only with no price fails");
assert.ok(r.issues.some((i) => i.id === "no_price_visible"), "no_price_visible present");
assert.ok(r.issues.some((i) => i.id === "contact_sales_only"), "contact_sales_only present");

r = auditPricingTrustHtml(`<html><body><p>Pro plan $49. Start your free trial today. A setup fee applies.</p></body></html>`, "https://example.com/pricing");
assert.equal(r.verdict, "review", "unclear pricing page is review");
assert.ok(r.issues.some((i) => i.id === "no_billing_period"), "no_billing_period present");
assert.ok(r.issues.some((i) => i.id === "trial_terms_unclear"), "trial_terms_unclear present");
assert.ok(r.issues.some((i) => i.id === "setup_fee_amount_unclear"), "setup_fee_amount_unclear present");

assert.equal(pricingTrustAuditTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(pricingTrustAuditTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(pricingTrustAuditTool.validate({ url: "https://example.com/pricing" }).ok, true, "public https URL accepted");

const fail = await pricingTrustAuditTool.run(
  { url: "https://example.com/pricing" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

console.log("pricing-trust-audit tests pass");
