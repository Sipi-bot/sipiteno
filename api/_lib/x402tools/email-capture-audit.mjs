// Email capture audit: can a visitor actually join the list on one public
// page, and is there a reason to? Parses the real served HTML for an email
// input and its form, the incentive or value proposition near it, privacy
// and no-spam reassurance, field friction beyond the email itself, label
// and autocomplete, submit wording and captcha. Funnel door.
// Distinct from form-friction-audit (any form, field by field) and from
// newsletter cost calculators on supplied numbers: this verdicts the
// capture offer itself on the served page.
// One served HTML page only. It never submits an address, does not open
// popups or exit-intent overlays, and does not judge list quality or
// deliverability. Unable to fetch is never clean and never failing:
// fetchPublicHtml fails closed (424/415, no charge) before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; capture forms, popups or incentives rendered only by client-side scripts may not appear. No address was submitted. Not a deliverability or legal verdict.";

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function attr(tag, name) {
  const m = String(tag || "").match(new RegExp(name + "\\s*=\\s*[\"']([^\"']*)[\"']", "i"));
  return m ? m[1] : "";
}

export function auditEmailCaptureHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);

  const inputs = [...src.matchAll(/<input\b[^>]*>/gi)].map((m) => m[0]);
  const emailInputs = inputs.filter((t) =>
    /type\s*=\s*["']email["']/i.test(t) ||
    /\b(?:name|id|placeholder|aria-label)\s*=\s*["'][^"']*e-?mail[^"']*["']/i.test(t));
  const emailInput = emailInputs[0] || null;

  // Form wrapping the first email input, if any.
  let formHtml = "";
  if (emailInput) {
    const at = src.indexOf(emailInput);
    const open = src.lastIndexOf("<form", at);
    const close = src.indexOf("</form>", at);
    if (open !== -1 && close !== -1 && open < at) formHtml = src.slice(open, close);
  }
  const scope = formHtml || src;
  const scopeText = stripTags(scope);
  const scopeInputs = [...scope.matchAll(/<input\b[^>]*>/gi)].map((m) => m[0])
    .filter((t) => !/type\s*=\s*["'](?:hidden|submit|button|image)["']/i.test(t));
  const extraFields = emailInput ? Math.max(0, scopeInputs.length - 1) : 0;

  const submitMatch = scope.match(/<input\b[^>]*type\s*=\s*["']submit["'][^>]*>/i);
  let submitText = "";
  const buttonMatch = scope.match(/<button\b[^>]*>([\s\S]*?)<\/button>/i);
  if (buttonMatch) submitText = stripTags(buttonMatch[1]);
  else if (submitMatch) submitText = attr(submitMatch[0], "value");

  const signals = {
    email_input_present: Boolean(emailInput),
    email_input_count: emailInputs.length,
    email_type_used: emailInput ? /type\s*=\s*["']email["']/i.test(emailInput) : false,
    inside_form: Boolean(formHtml),
    extra_fields_beyond_email: extraFields,
    label_or_placeholder: emailInput
      ? Boolean(attr(emailInput, "placeholder") || attr(emailInput, "aria-label") ||
          (attr(emailInput, "id") && new RegExp("for\\s*=\\s*[\"']" + attr(emailInput, "id") + "[\"']", "i").test(src)))
      : false,
    autocomplete_email: emailInput ? /autocomplete\s*=\s*["']email["']/i.test(emailInput) : false,
    incentive_or_value_prop: /\b(?:\d+\s*%\s*off|discount|free\s+(?:guide|ebook|checklist|trial|shipping|download|resource)|join\s+(?:\d|our|the)|newsletter|weekly|tips|get\s+(?:\d+\s*%|free|our|the))\b/i.test(text),
    privacy_reassurance: /\b(?:no spam|unsubscribe|privacy|we (?:never|won'?t) (?:share|sell)|opt[- ]?out)\b/i.test(text),
    double_opt_in_mentioned: /\b(?:confirm your (?:email|subscription)|double opt[- ]?in|check your inbox to confirm)\b/i.test(text),
    // Only a capture form can carry capture captcha: with no email input
    // the scope is the whole page, and a captcha elsewhere (login, search)
    // is not friction on a capture offer that does not exist.
    captcha_in_form: Boolean(emailInput) && /\b(?:captcha|hcaptcha|turnstile)\b/i.test(scope),
    submit_text: submitText || null,
    specific_submit_wording: Boolean(submitText) && !/^(?:submit|send|ok|go|sign up)$/i.test(submitText.trim()),
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!signals.email_input_present) {
    issues.push({ id: "no_email_capture", severity: "high", detail: "no email input found in the served HTML, so a visitor cannot join the list from this page as served (a script-rendered popup would not appear here)" });
  }
  if (signals.email_input_present && !signals.inside_form) {
    issues.push({ id: "email_input_outside_form", severity: "medium", detail: "email input is not inside a form element in the served HTML, so submission depends entirely on client-side script" });
  }
  if (signals.email_input_present && !signals.email_type_used) {
    issues.push({ id: "email_input_not_type_email", severity: "medium", detail: "email field does not use type=email, losing mobile keyboards and built-in validation" });
  }
  if (signals.email_input_present && !signals.incentive_or_value_prop) {
    issues.push({ id: "no_incentive_or_value_prop", severity: "high", detail: "no discount, free resource, newsletter promise or other reason to subscribe found in the page text near the capture offer" });
  }
  if (signals.email_input_present && !signals.privacy_reassurance) {
    issues.push({ id: "no_privacy_reassurance", severity: "medium", detail: "no no-spam, unsubscribe or privacy reassurance found, a common reason visitors withhold an address" });
  }
  if (extraFields >= 3) {
    issues.push({ id: "too_many_extra_fields", severity: "high", detail: `${extraFields} extra visible fields beyond the email address in the capture form` });
  } else if (extraFields >= 1) {
    issues.push({ id: "extra_fields_beyond_email", severity: "low", detail: `${extraFields} extra visible field(s) beyond the email address in the capture form` });
  }
  if (signals.email_input_present && !signals.label_or_placeholder) {
    issues.push({ id: "email_field_unlabelled", severity: "medium", detail: "email field has no label, placeholder or aria-label in the served HTML" });
  }
  if (signals.email_input_present && !signals.autocomplete_email) {
    issues.push({ id: "no_autocomplete_email", severity: "low", detail: "email field lacks autocomplete=email, so browsers cannot autofill it reliably" });
  }
  if (signals.captcha_in_form) {
    issues.push({ id: "captcha_on_capture", severity: "medium", detail: "captcha present in the capture form, added friction on a low-risk signup" });
  }
  if (signals.email_input_present && !signals.specific_submit_wording) {
    issues.push({ id: "generic_submit_wording", severity: "low", detail: submitText ? `submit wording "${submitText}" does not restate the offer` : "no submit button text found in the capture form" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https, so addresses are collected over an insecure connection" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(?:newsletter|subscribe|join|e-?mail)\b/i);
  return { score, verdict, signals, issues, evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null };
}

export const emailCaptureAuditTool = {
  slug: "email-capture-audit",
  path: "/api/x402/email-capture-audit",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Email Capture Check",
  tags: ["funnel", "email", "newsletter", "conversion", "ecommerce"],
  description:
    "Email capture audit of one public page (max 4 MB, SSRF-guarded): fetches the real page and verdicts the list-building offer itself, email input and form presence, type=email, incentive or value proposition, privacy and no-spam reassurance, extra fields beyond the address, label and autocomplete, captcha and submit wording, with issues, score and verdict. For Shopify and WooCommerce merchants, SaaS founders and CRO agents before traffic is spent on a page that cannot capture it. Reads one served page only; it never submits an address and does not open script-rendered popups. $0.02 USDC. Free preview at /api/x402/email-capture-audit-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one page with an email capture offer", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://example.com/" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      signals: { type: "object" },
      issues: { type: "array" },
    },
    required: ["url", "score", "verdict", "signals", "issues"],
  },
  outputExample: {
    url: "https://example.com/",
    score: 63,
    verdict: "fail",
    signals: {
      email_input_present: true, email_input_count: 1, email_type_used: true,
      inside_form: true, extra_fields_beyond_email: 0, label_or_placeholder: true,
      autocomplete_email: false, incentive_or_value_prop: false,
      privacy_reassurance: false, double_opt_in_mentioned: false,
      captcha_in_form: false, submit_text: "Submit",
      specific_submit_wording: false, https_final_url: true,
    },
    issues: [{ id: "no_incentive_or_value_prop", severity: "high", detail: "no discount, free resource, newsletter promise or other reason to subscribe found in the page text near the capture offer" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditEmailCaptureHtml(page.html, page.final_url);
    return { ok: true, result: { url, final_url: page.final_url, http_status: page.http_status, ...audit, checked_at: new Date().toISOString(), disclaimer: DISCLAIMER } };
  },
};
