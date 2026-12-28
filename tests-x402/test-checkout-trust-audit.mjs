import assert from "node:assert";
import { auditCheckoutTrustHtml, checkoutTrustAuditTool } from "../api/_lib/x402tools/checkout-trust-audit.mjs";

const fullTrust = `<html><body>
  <p>Secure checkout. We accept Visa, Mastercard, PayPal and Apple Pay.</p>
  <p>30-day money-back guarantee. Free returns within 30 days.</p>
  <p>Free shipping over $50. Estimated delivery in 3 days.</p>
  <p>Contact us or use live chat. Guest checkout available, no account needed.</p>
  <p>Subscribe and save 15%. Cancel anytime, no commitment.</p>
</body></html>`;
let r = auditCheckoutTrustHtml(fullTrust, "https://example.com/product");
assert.equal(r.verdict, "pass", "full trust passes");
assert.equal(r.score, 100, "full trust scores 100");
assert.equal(r.issues.length, 0, "full trust has no issues");

r = auditCheckoutTrustHtml(`<html><body><h1>Buy now</h1><button>Add to cart</button></body></html>`, "https://example.com/product");
assert.equal(r.verdict, "fail", "bare buy page fails");
assert.ok(r.issues.some((i) => i.id === "no_payment_methods_visible"), "bare page: no payment methods");
assert.ok(r.issues.some((i) => i.id === "no_guarantee_or_returns"), "bare page: no guarantee or returns");

r = auditCheckoutTrustHtml(`<html><body>Subscribe and save 20% on every recurring order. Visa and Mastercard accepted.</body></html>`, "https://example.com/product");
assert.ok(r.issues.some((i) => i.id === "subscription_without_cancellation_terms"), "subscription without cancellation terms flagged");

r = auditCheckoutTrustHtml(`<html><body><img alt="Visa Mastercard PayPal" src="/pay.png"><p>Secure checkout</p></body></html>`, "https://example.com/product");
assert.ok(r.payment_methods.includes("visa"), "payment method in image alt text counted");
assert.ok(!r.issues.some((i) => i.id === "no_payment_methods_visible"), "alt-text payment methods are visible");

assert.equal(checkoutTrustAuditTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(checkoutTrustAuditTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(checkoutTrustAuditTool.validate({ url: "https://example.com/" }).ok, true, "public https URL accepted");

const fail = await checkoutTrustAuditTool.run(
  { url: "https://example.com/" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

console.log("checkout-trust-audit tests pass");
