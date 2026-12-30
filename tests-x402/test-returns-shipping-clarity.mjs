import assert from "node:assert";
import { auditReturnsShippingHtml, returnsShippingClarityTool } from "../api/_lib/x402tools/returns-shipping-clarity.mjs";

let r = auditReturnsShippingHtml(`<html><body><p>30-day returns with free returns and a prepaid label. Refund within 5 business days to your original payment method. Exchanges available, damaged or defective items replaced. Free shipping over $75, delivery in 2-4 business days. International shipping available, duties and taxes calculated at checkout.</p><a href="/returns-and-shipping">Returns and shipping policy</a><p>Contact us: support@example.com</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "pass", "good page passes");
assert.equal(r.score, 100, "good page scores 100");
assert.equal(r.signals.return_window_days, 30, "return window extracted");
assert.equal(r.signals.free_shipping_threshold, 75, "free shipping threshold extracted");
assert.equal(r.signals.delivery_min_business_days, 2, "delivery estimate extracted");

r = auditReturnsShippingHtml(`<html><body><p>Buy shoes</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "fail", "bare page fails");
assert.ok(r.issues.some((i) => i.id === "no_returns_policy_mentioned"), "no_returns_policy_mentioned present");
assert.ok(r.issues.some((i) => i.id === "no_shipping_cost_info"), "no_shipping_cost_info present");

r = auditReturnsShippingHtml(`<html><body><p>Returns accepted, exchanges available, damaged items replaced. Refund within 5 business days to your original payment method. Free shipping over $75, delivery in 2-4 business days. International shipping available.</p><a href="/returns">Returns policy</a><p>Contact us</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "review", "vague page reviews");
assert.ok(r.issues.some((i) => i.id === "no_return_window"), "no_return_window present");
assert.ok(r.issues.some((i) => i.id === "return_shipping_cost_unclear"), "return_shipping_cost_unclear present");

r = auditReturnsShippingHtml(`<html><body><p>All sales final, no returns. Damaged or defective items replaced, exchanges for damaged items. Free shipping over $50, delivery in 3-5 business days. International shipping available, duties and taxes calculated at checkout.</p><a href="/shipping">Shipping policy</a><p>Contact us: support@example.com</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "review", "all-sales-final page reviews");
assert.ok(r.issues.some((i) => i.id === "returns_not_accepted_stated"), "returns_not_accepted_stated present");

assert.equal(returnsShippingClarityTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(returnsShippingClarityTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(returnsShippingClarityTool.validate({ url: "https://example.com/" }).ok, true, "public https URL accepted");

const fail = await returnsShippingClarityTool.run(
  { url: "https://example.com/" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

console.log("returns-shipping-clarity tests pass");
