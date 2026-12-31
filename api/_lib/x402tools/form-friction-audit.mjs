// Form friction audit: how much work does one public lead, signup or
// checkout-adjacent form ask of a first-time visitor? Field and required
// counts, sensitive asks, labels, autocomplete, input types, captcha,
// privacy reassurance and submit wording, parsed from the real served HTML.
// Funnel door (Merchant adjacent). Distinct from the catalog's formula-only
// form calculators: this fetches and reads the actual page.
// One served HTML page only. It does not submit the form, create an account
// or judge what happens after submit. Forms rendered only by client-side
// scripts may not appear. Unable to fetch is never clean and never failing:
// fetchPublicHtml fails closed (424/415, no charge) before any verdict.
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated scan of one public HTML page as served to a crawler; forms rendered only by client-side scripts may not appear, and the form is never submitted. Not a conversion, accessibility or legal verdict.";

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"));
  return m ? m[1] : null;
}

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function auditFormFrictionHtml(html, finalUrl = "") {
  const src = String(html || "");
  const text = stripTags(src);

  const formBlocks = [...src.matchAll(/<form\b[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  // Score the main lead/signup form, not every form on the page merged:
  // a site-search box (type search, name q/search) is not form friction,
  // and merging it with the real form invents fields. Pick the form with
  // the most visible non-search fields; ties keep document order.
  const isSearchTag = (tag) =>
    /type\s*=\s*["']search["']/i.test(tag) ||
    /\b(?:name|id)\s*=\s*["'](?:q|search|query|keyword)["']/i.test(tag) ||
    /role\s*=\s*["']searchbox["']/i.test(tag);
  const visibleFieldCount = (block) =>
    [...block.matchAll(/<(?:input|select|textarea)\b[^>]*>/gi)]
      .map((m) => m[0])
      .filter((t) => !/type\s*=\s*["'](?:hidden|submit|button|image|reset)["']/i.test(t) && !isSearchTag(t))
      .length;
  let mainForm = null;
  for (const block of formBlocks) {
    if (!mainForm || visibleFieldCount(block) > visibleFieldCount(mainForm)) mainForm = block;
  }
  const scope = mainForm || src;

  const labelFors = new Set(
    [...src.matchAll(/<label\b[^>]*\bfor\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1])
  );

  const fieldTags = [...scope.matchAll(/<(?:input|select|textarea)\b[^>]*>/gi)].map((m) => m[0]);
  const fields = fieldTags
    .map((tag) => {
      const type = (attr(tag, "type") || (tag.startsWith("<select") ? "select" : tag.startsWith("<textarea") ? "textarea" : "text")).toLowerCase();
      return {
        tag,
        type,
        name: (attr(tag, "name") || attr(tag, "id") || "").toLowerCase(),
        id: attr(tag, "id"),
        required: /\brequired\b/i.test(tag) || /aria-required\s*=\s*["']true["']/i.test(tag),
        autocomplete: attr(tag, "autocomplete"),
        placeholder: attr(tag, "placeholder"),
        ariaLabel: attr(tag, "aria-label"),
      };
    })
    .filter((f) => !["hidden", "submit", "button", "image", "reset", "search"].includes(f.type) && !isSearchTag(f.tag));

  const submitTags = [...scope.matchAll(/<(?:button|input)\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((t) => /type\s*=\s*["']submit["']/i.test(t) || /^<button(?![^>]*type\s*=)/i.test(t));
  const submitText = submitTags
    .map((t) => attr(t, "value") || "")
    .join(" ")
    .trim();
  const buttonTextMatch = scope.match(/<button\b[^>]*>([\s\S]*?)<\/button>/i);
  const submitWording = (submitText || (buttonTextMatch ? stripTags(buttonTextMatch[1]) : "")).trim();

  const requiredCount = fields.filter((f) => f.required).length;
  const sensitive = fields.filter(
    (f) => f.type === "password" || f.type === "tel" || /phone|mobile|date.?of.?birth|dob|card|ssn|salary|revenue/.test(f.name)
  );
  const unlabelled = fields.filter((f) => !(f.id && labelFors.has(f.id)) && !f.ariaLabel);
  const placeholderOnly = unlabelled.filter((f) => f.placeholder);
  const identityFields = fields.filter((f) => /email|name|tel|phone/.test(f.name) || f.type === "email" || f.type === "tel");
  const noAutocomplete = identityFields.filter((f) => !f.autocomplete);
  const emailAsText = fields.filter((f) => /email/.test(f.name) && f.type === "text");

  const signals = {
    form_in_served_html: formBlocks.length > 0,
    field_count: fields.length,
    required_count: requiredCount,
    sensitive_ask_count: sensitive.length,
    forms_in_served_html: formBlocks.length,
    captcha_present: /recaptcha|hcaptcha|turnstile|g-recaptcha/i.test(scope),
    privacy_reassurance: /\b(no spam|we respect your privacy|privacy policy|unsubscribe anytime|your data is safe|we never share)\b/i.test(text),
    multi_step_hint: /\bstep\s*[12]\s*(?:of|\/)\s*\d\b/i.test(text),
    inline_validation_attrs: fields.some((f) => f.required || /\bpattern\s*=/.test(f.tag) || ["email", "tel", "url", "number"].includes(f.type)),
    submit_button_present: submitTags.length > 0,
    https_final_url: /^https:\/\//i.test(String(finalUrl || "")),
  };

  const issues = [];
  if (!signals.form_in_served_html) {
    issues.push({ id: "no_form_in_served_html", severity: "high", detail: "no form element in the served HTML; if the form is rendered by client-side scripts, crawlers and some agents cannot see or fill it, and this audit cannot score it" });
  } else if (fields.length === 0) {
    issues.push({ id: "form_without_fields", severity: "high", detail: "form element present but no visible input, select or textarea fields in the served HTML" });
  }
  if (fields.length > 12) {
    issues.push({ id: "too_many_fields", severity: "high", detail: `${fields.length} visible fields on one form; long first-contact forms are a classic abandonment point` });
  } else if (fields.length > 7) {
    issues.push({ id: "many_fields", severity: "medium", detail: `${fields.length} visible fields; consider asking the rest after first contact or splitting into steps` });
  }
  if (requiredCount > 5) {
    issues.push({ id: "many_required_fields", severity: "medium", detail: `${requiredCount} required fields; each required field is a reason to leave before first value` });
  }
  if (sensitive.length > 0 && fields.length > 0) {
    issues.push({ id: "sensitive_asks_upfront", severity: "medium", detail: `${sensitive.length} sensitive ask(s) upfront (${sensitive.map((f) => f.name || f.type).slice(0, 4).join(", ")}); phone, password or personal data before value is shown raises abandonment` });
  }
  if (unlabelled.length > 0 && fields.length > 0) {
    issues.push({ id: "fields_without_labels", severity: placeholderOnly.length === unlabelled.length ? "low" : "medium", detail: `${unlabelled.length} field(s) without a label element or aria-label${placeholderOnly.length ? `, ${placeholderOnly.length} relying on placeholder text that disappears while typing` : ""}` });
  }
  if (noAutocomplete.length > 0) {
    issues.push({ id: "missing_autocomplete", severity: "low", detail: `${noAutocomplete.length} identity field(s) without an autocomplete attribute; browsers cannot autofill what is not declared` });
  }
  if (emailAsText.length > 0) {
    issues.push({ id: "email_field_not_email_type", severity: "medium", detail: "email field uses type text, so mobile keyboards and browser validation do not help the visitor" });
  }
  if (signals.captcha_present) {
    issues.push({ id: "captcha_friction", severity: "medium", detail: "captcha challenge on the form; it blocks bots and some paying humans, and invisible or risk-based checks convert better" });
  }
  if (signals.form_in_served_html && !signals.privacy_reassurance) {
    issues.push({ id: "no_privacy_reassurance", severity: "low", detail: "no no-spam, privacy or unsubscribe reassurance wording on this page near the ask" });
  }
  if (signals.form_in_served_html && !signals.submit_button_present) {
    issues.push({ id: "no_submit_button", severity: "medium", detail: "no submit button found in the served form HTML" });
  } else if (/^submit$/i.test(submitWording)) {
    issues.push({ id: "generic_submit_wording", severity: "low", detail: "submit button says only Submit; naming the outcome the visitor gets converts better" });
  }
  if (finalUrl && !signals.https_final_url) {
    issues.push({ id: "non_https_final_url", severity: "high", detail: "final URL after redirects is not https, so form data would not be encrypted in transit" });
  }

  let score = 100;
  for (const i of issues) score -= i.severity === "high" ? 25 : i.severity === "medium" ? 12 : 4;
  score = Math.max(0, score);
  const high = issues.filter((i) => i.severity === "high").length;
  const verdict = high ? "fail" : issues.length ? "review" : "pass";

  const evidenceMatch = text.match(/\b(no spam|unsubscribe anytime|step\s*[12]\s*(?:of|\/)\s*\d)\b/i);
  return {
    score,
    verdict,
    signals,
    fields: fields.map((f) => ({ name: f.name || null, type: f.type, required: f.required })),
    submit_wording: submitWording || null,
    issues,
    evidence_snippet: evidenceMatch ? snippet(text, text.indexOf(evidenceMatch[0])) : null,
  };
}

export const formFrictionAuditTool = {
  slug: "form-friction-audit",
  path: "/api/x402/form-friction-audit",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno Form Friction Audit",
  tags: ["ecommerce", "forms", "cro", "funnel", "leadgen"],
  description:
    "Form friction audit of one public lead, signup or checkout-adjacent page (max 4 MB, SSRF-guarded): fetches the real page and parses its form for visible and required field counts, sensitive asks upfront, missing labels, missing autocomplete, wrong input types, captcha, privacy reassurance and submit wording, with issues, score and verdict. For merchants, SaaS signup owners and funnel or CRO agents before paying for traffic or a teardown. Reads one served page only; it never submits the form. $0.02 USDC. Free preview at /api/x402/form-friction-audit-preview. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one page with a lead, signup or checkout-adjacent form", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://mudwtr.com/" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      signals: { type: "object" },
      fields: { type: "array" },
      issues: { type: "array" },
    },
    required: ["url", "score", "verdict", "signals", "fields", "issues"],
  },
  outputExample: {
    url: "https://mudwtr.com/",
    score: 84,
    verdict: "review",
    signals: {
      form_in_served_html: true,
      field_count: 3,
      required_count: 2,
      sensitive_ask_count: 0,
      captcha_present: false,
      privacy_reassurance: true,
      multi_step_hint: false,
      inline_validation_attrs: true,
      submit_button_present: true,
      https_final_url: true,
    },
    fields: [
      { name: "name", type: "text", required: true },
      { name: "email", type: "email", required: true },
      { name: "company", type: "text", required: false },
    ],
    submit_wording: "Get my audit",
    issues: [{ id: "missing_autocomplete", severity: "low", detail: "2 identity field(s) without an autocomplete attribute; browsers cannot autofill what is not declared" }],
    evidence_snippet: null,
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditFormFrictionHtml(page.html, page.final_url);
    return {
      ok: true,
      result: {
        url,
        final_url: page.final_url,
        http_status: page.http_status,
        ...audit,
        checked_at: new Date().toISOString(),
        disclaimer: DISCLAIMER,
      },
    };
  },
};
