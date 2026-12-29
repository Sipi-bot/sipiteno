import assert from "node:assert";
import { auditAffiliateProgramHtml, affiliateProgramAuditTool } from "../api/_lib/x402tools/affiliate-program-audit.mjs";

const full = `<html><body><h1>Affiliate program</h1>
  <p>Earn 30% recurring commission on every sale. 60-day cookie.</p>
  <p>Minimum payout $50, paid monthly via PayPal.</p>
  <a href="/affiliates/signup">Join the affiliate program</a>
  <a href="/affiliate-terms">Program terms</a>
  <p>Questions? Contact partners@example.com</p></body></html>`;
let r = auditAffiliateProgramHtml(full, "https://example.com/affiliates");
assert.equal(r.verdict, "pass", "full program page passes");
assert.equal(r.score, 100, "full program page scores 100");
assert.equal(r.signals.cookie_duration_days, 60, "cookie 60 days");
assert.ok(r.signals.commission_rates_found.includes("30%"), "rate 30% found");

r = auditAffiliateProgramHtml(`<html><body><h1>Partners</h1><p>Work with us.</p></body></html>`, "https://example.com/partners");
assert.equal(r.verdict, "fail", "bare partner page fails");
assert.ok(r.issues.some((i) => i.id === "no_commission_rate"), "no_commission_rate present");
assert.ok(r.issues.some((i) => i.id === "no_signup_path"), "no_signup_path present");

r = auditAffiliateProgramHtml(`<html><body><p>Earn 20% commission on sales.</p><a href="/affiliates/signup">Join the affiliate program</a><a href="/affiliate-terms">Program terms</a><p>Contact partners@example.com</p></body></html>`, "https://example.com/affiliates");
assert.equal(r.verdict, "review", "vague program page is review");
assert.ok(r.issues.some((i) => i.id === "no_cookie_duration"), "no_cookie_duration present");
assert.ok(r.issues.some((i) => i.id === "no_payout_terms"), "no_payout_terms present");
assert.ok(r.issues.some((i) => i.id === "recurring_unclear"), "recurring_unclear present");

assert.equal(affiliateProgramAuditTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(affiliateProgramAuditTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(affiliateProgramAuditTool.validate({ url: "https://example.com/affiliates" }).ok, true, "public https URL accepted");

const fail = await affiliateProgramAuditTool.run(
  { url: "https://example.com/affiliates" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

console.log("affiliate-program-audit tests pass");
