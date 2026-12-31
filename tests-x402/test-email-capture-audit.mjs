import assert from "node:assert";
import { auditEmailCaptureHtml, emailCaptureAuditTool } from "../api/_lib/x402tools/email-capture-audit.mjs";

let r = auditEmailCaptureHtml(`<html><body><p>Join our newsletter, get 10% off. No spam, unsubscribe anytime.</p><form><label for="em">Email</label><input id="em" type="email" name="email" autocomplete="email" placeholder="you@example.com"><input type="submit" value="Get 10% off"></form></body></html>`, "https://example.com/");
assert.equal(r.verdict, "pass", "good capture passes");
assert.equal(r.score, 100, "good capture scores 100");

r = auditEmailCaptureHtml(`<html><body><p>Buy shoes</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "fail", "bare page fails");
assert.ok(r.issues.some((i) => i.id === "no_email_capture"), "no_email_capture present");

r = auditEmailCaptureHtml(`<html><body><form><input type="text" name="email"><input type="text" name="first"><input type="text" name="last"><input type="text" name="phone"><div class="captcha"></div><input type="submit" value="Submit"></form></body></html>`, "https://example.com/");
assert.equal(r.verdict, "fail", "weak form fails");
assert.ok(r.issues.some((i) => i.id === "no_incentive_or_value_prop"), "no_incentive_or_value_prop present");
assert.ok(r.issues.some((i) => i.id === "too_many_extra_fields"), "too_many_extra_fields present");
assert.ok(r.issues.some((i) => i.id === "captcha_on_capture"), "captcha_on_capture present");
assert.equal(r.signals.submit_text, "Submit", "submit text extracted");

assert.equal(emailCaptureAuditTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(emailCaptureAuditTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(emailCaptureAuditTool.validate({ url: "https://example.com/" }).ok, true, "public https URL accepted");

const fail = await emailCaptureAuditTool.run(
  { url: "https://example.com/" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

r = auditEmailCaptureHtml(`<html><body><form action="/login"><div class="captcha"></div><input type="submit" value="Log in"></form><p>Buy shoes</p></body></html>`, "https://example.com/");
assert.equal(r.signals.captcha_in_form, false, "captcha elsewhere is not capture friction without an email input");
assert.ok(!r.issues.some((i) => i.id === "captcha_on_capture"), "no captcha_on_capture without email capture");
assert.ok(r.issues.some((i) => i.id === "no_email_capture"), "no_email_capture still present");

console.log("email-capture-audit tests pass");
