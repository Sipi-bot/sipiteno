import assert from "node:assert";
import { auditFormFrictionHtml, formFrictionAuditTool } from "../api/_lib/x402tools/form-friction-audit.mjs";

const good = `<html><body><form action="/signup">
  <label for="n">Name</label><input id="n" name="name" type="text" autocomplete="name" required>
  <label for="e">Email</label><input id="e" name="email" type="email" autocomplete="email" required>
  <p>No spam. Unsubscribe anytime.</p>
  <button type="submit">Get my audit</button>
</form></body></html>`;
let r = auditFormFrictionHtml(good, "https://example.com/signup");
assert.equal(r.verdict, "pass", "short labelled form passes");
assert.equal(r.score, 100, "short labelled form scores 100");
assert.equal(r.issues.length, 0, "short labelled form has no issues");

const fields = Array.from({ length: 14 }, (_, i) => `<input name="field${i}" type="text" placeholder="Field ${i}" required>`).join("");
r = auditFormFrictionHtml(`<html><body><form>${fields}<input name="phone" type="tel" placeholder="Phone"><div class="g-recaptcha"></div><input type="submit" value="Submit"></form></body></html>`, "https://example.com/lead");
assert.equal(r.verdict, "fail", "long form fails");
assert.ok(r.issues.some((i) => i.id === "too_many_fields"), "long form: too_many_fields");
assert.ok(r.issues.some((i) => i.id === "sensitive_asks_upfront"), "phone ask flagged");
assert.ok(r.issues.some((i) => i.id === "captcha_friction"), "captcha flagged");
assert.ok(r.issues.some((i) => i.id === "generic_submit_wording"), "generic Submit flagged");

r = auditFormFrictionHtml(`<html><body><h1>Welcome</h1><p>Join us.</p></body></html>`, "https://example.com/");
assert.equal(r.verdict, "fail", "no form in served HTML is never clean");
assert.ok(r.issues.some((i) => i.id === "no_form_in_served_html"), "no-form issue present");

r = auditFormFrictionHtml(`<html><body><form><label for="e">Email</label><input id="e" name="email" type="text" autocomplete="email"><button type="submit">Join now</button></form><p>We respect your privacy.</p></body></html>`, "https://example.com/");
assert.ok(r.issues.some((i) => i.id === "email_field_not_email_type"), "email as type text flagged");

assert.equal(formFrictionAuditTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(formFrictionAuditTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(formFrictionAuditTool.validate({ url: "https://example.com/" }).ok, true, "public https URL accepted");

const fail = await formFrictionAuditTool.run(
  { url: "https://example.com/" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

r = auditFormFrictionHtml(`<html><body><form action="/search"><input type="search" name="q" placeholder="Search"><button type="submit">Search</button></form><form action="/signup"><label for="e">Email</label><input id="e" name="email" type="email" autocomplete="email" required><p>No spam.</p><button type="submit">Get my audit</button></form></body></html>`, "https://example.com/");
assert.equal(r.signals.field_count, 1, "search box is not scored as the lead form");
assert.equal(r.signals.forms_in_served_html, 2, "both forms counted in signals");
assert.equal(r.verdict, "pass", "search form does not add friction to a clean signup form");

console.log("form-friction-audit tests pass");
