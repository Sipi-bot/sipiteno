import assert from "node:assert";
import { auditSubscriptionRecoveryHtml, subscriptionRecoveryReadinessTool } from "../api/_lib/x402tools/subscription-recovery-readiness.mjs";

const full = `<html><body><h1>Billing help</h1>
  <p>If your payment fails, we will email you about the failed payment.</p>
  <p>You keep access during a grace period of 7 days. We retry your card 3 times.</p>
  <p>Update your card in billing settings. Pause or cancel your subscription anytime.</p>
  <p>You can reactivate your subscription later. Contact support.</p></body></html>`;
let r = auditSubscriptionRecoveryHtml(full, "https://example.com/billing");
assert.equal(r.verdict, "pass", "full billing page passes");
assert.equal(r.score, 100, "full billing page scores 100");
assert.equal(r.signals.grace_period_days, 7, "grace 7 days");
assert.equal(r.signals.retry_attempts_found, 3, "retry 3 attempts");

r = auditSubscriptionRecoveryHtml(`<html><body><h1>Subscribe</h1><p>Join now.</p></body></html>`, "https://example.com/subscribe");
assert.equal(r.verdict, "fail", "bare subscribe page fails");
assert.ok(r.issues.some((i) => i.id === "no_failed_payment_handling"), "no_failed_payment_handling present");
assert.ok(r.issues.some((i) => i.id === "no_payment_update_path"), "no_payment_update_path present");

r = auditSubscriptionRecoveryHtml(`<html><body><p>If your payment fails, update your card. Cancel anytime.</p></body></html>`, "https://example.com/billing");
assert.equal(r.verdict, "review", "vague billing page is review");
for (const id of ["no_grace_period", "no_retry_info", "no_customer_notification", "no_reactivation_path"]) {
  assert.ok(r.issues.some((i) => i.id === id), id + " present");
}

assert.equal(subscriptionRecoveryReadinessTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(subscriptionRecoveryReadinessTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(subscriptionRecoveryReadinessTool.validate({ url: "https://example.com/billing" }).ok, true, "public https URL accepted");

const fail = await subscriptionRecoveryReadinessTool.run(
  { url: "https://example.com/billing" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

console.log("subscription-recovery-readiness tests pass");
