// x402-support-reply: draft a complete customer support reply
// email from a few facts, offline. Support agents and AI
// assistants need consistent replies for common issue types.
// Send issue= one of refund, delay, bug, billing, shipping,
// account, tone= one of apologetic, friendly, formal
// (default apologetic), plus optional customer= name,
// order= reference and details= one-line context. Returns
// subject and body, ready to send after a quick review.
// Deterministic templates, no network. Charged $0.002 USDC
// on Base. Preview at /api/x402/x402-support-reply-preview.

export const supportReplyTool = {
  slug: "x402-support-reply",
  path: "/api/x402/x402-support-reply",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Support Reply",
  tags: ["email", "business"],
  description:
"Draft a complete customer support reply email from a few facts, offline. Support agents and AI assistants need consistent replies for common issue types. Send issue= refund, delay, bug, billing, shipping or account; tone= apologetic, friendly or formal (default apologetic); optional customer= name, order= ref and details= context. Returns subject and body, ready after review. Deterministic templates, no network. $0.002 USDC on Base. Preview at /api/x402/x402-support-reply-preview.",
  params: {
    issue: { description: "refund | delay | bug | billing | shipping | account", example: "refund" },
    customer: { description: "Customer first name", example: "Dana" },
    order: { description: "Order or ticket reference", example: "1042-A" },
    details: { description: "One-line context", example: "double charge on Nov 30" },
    tone: { description: "apologetic | friendly | formal", example: "apologetic" },
  },
  required: ["issue"],
  exampleQuery: { issue: "refund", customer: "Dana", order: "1042-A" },
  outputSchema: { type: "object", properties: { subject: { type: "string" }, body: { type: "string" }, "tone": { "type": "string" }, "issue": { "type": "string" } }, required: ["subject", "body"] },
  outputExample: {
      "subject": "Update on your refund request (ref 1042-A)",
      "body": "Hi Dana,\n\nI am sorry for the trouble with your refund.\n\nThe refund goes back to your original payment method once approved.\n\nBest regards,\nSupport Team",
      "tone": "apologetic",
      "issue": "refund"
    },
  validate(q) {
    const ISSUES = ["refund", "delay", "bug", "billing", "shipping", "account"];
    const TONES = ["apologetic", "friendly", "formal"];
    const issue = String(q?.issue ?? "").trim().toLowerCase();
    if (!ISSUES.includes(issue)) return { ok: false, error: "bad_issue" };
    const tone = String(q?.tone ?? "apologetic").trim().toLowerCase();
    if (!TONES.includes(tone)) return { ok: false, error: "bad_tone" };
    const customer = String(q?.customer ?? "").trim().slice(0, 60);
    const order = String(q?.order ?? "").trim().slice(0, 40);
    const details = String(q?.details ?? "").trim().slice(0, 300);
    return { ok: true, value: { issue, tone, customer, order, details } };
  },
  async run(v) {
    if (!v || typeof v !== "object" || v.tone === undefined) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const name = v.customer || "there";
    const ref = v.order ? ` (ref ${v.order})` : "";
    const detailLine = v.details ? ` You mentioned: ${v.details}.` : "";
    const T = {
      refund: {
        apologetic: { subject: `Update on your refund request${ref}`, opener: "I am sorry for the trouble with your refund." },
        friendly: { subject: `Your refund is on it${ref}`, opener: "Thanks for flagging this - let me sort your refund out." },
        formal: { subject: `Refund request received${ref}`, opener: "We acknowledge your refund request and are processing it." },
        closer: "The refund goes back to your original payment method once approved.",
      },
      delay: {
        apologetic: { subject: `About the delay on your order${ref}`, opener: "I am sorry your order is taking longer than promised." },
        friendly: { subject: `Quick update on your order${ref}`, opener: "Thanks for your patience while we catch up on your order." },
        formal: { subject: `Order status update${ref}`, opener: "We confirm a delay in the fulfilment of your order." },
        closer: "I will update you as soon as the status changes.",
      },
      bug: {
        apologetic: { subject: `We are on that bug${ref}`, opener: "I am sorry you ran into this bug - that should not happen." },
        friendly: { subject: `Got the bug, fixing it${ref}`, opener: "Good catch, and thank you for reporting it." },
        formal: { subject: `Reported issue under review${ref}`, opener: "Your issue report has been logged and is under review." },
        closer: "A fix or workaround will follow in the next update.",
      },
      billing: {
        apologetic: { subject: `Billing question resolved${ref}`, opener: "I am sorry for the confusion on your invoice." },
        friendly: { subject: `Let us clear up your invoice${ref}`, opener: "Happy to help sort out your billing question." },
        formal: { subject: `Billing inquiry response${ref}`, opener: "We have reviewed the billing records for your account." },
        closer: "Any correction will appear on your next statement or as a credit.",
      },
      shipping: {
        apologetic: { subject: `Your shipment${ref}`, opener: "I am sorry your shipment has not arrived as expected." },
        friendly: { subject: `Tracking your package${ref}`, opener: "Let me look into where your package is right now." },
        formal: { subject: `Shipment status${ref}`, opener: "We have checked the current status of your shipment." },
        closer: "If the carrier shows no movement within 48 hours, we ship a replacement.",
      },
      account: {
        apologetic: { subject: `Help with your account${ref}`, opener: "I am sorry for the trouble accessing your account." },
        friendly: { subject: `Getting your account sorted${ref}`, opener: "Thanks for reaching out - let us get your account working." },
        formal: { subject: `Account support${ref}`, opener: "We have received your request regarding your account." },
        closer: "Reply to this email if anything still looks off after the fix.",
      },
    }[v.issue];
    const tone = T[v.tone];
    const body = `Hi ${name},\n\n${tone.opener}${detailLine}\n\n${T.closer}\n\nBest regards,\nSupport Team`;
    return { ok: true, result: { subject: tone.subject, body, tone: v.tone, issue: v.issue } };
  },
};
