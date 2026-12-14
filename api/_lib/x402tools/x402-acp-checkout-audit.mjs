// x402-acp-checkout-audit: grade an ACP (Agentic Commerce Protocol,
// OpenAI x Stripe) checkout session response - the object a business returns
// so an agent can render checkout and pay on behalf of a buyer (Instant
// Checkout in ChatGPT is the first deployment).
// Grounded in the public JSON schema spec/2026-04-17 (agenticcommerce.dev,
// Apache 2.0):
//   CheckoutSessionBase requires: id, status, currency, line_items, totals,
//     fulfillment_options, messages, links, capabilities
//   protocol {version: YYYY-MM-DD} carries the ACP protocol version
//   status enum (11): incomplete, not_ready_for_payment, requires_escalation,
//     authentication_required, ready_for_payment, pending_approval,
//     complete_in_progress, completed, canceled, in_progress, expired
//   LineItem requires: id, item{id required}, quantity, totals
//   Total requires: type, display_text, amount (integer minor units)
//   fulfillment options require: type, id, title, totals
//   messages require: type, content_type, content
//   links require: type, url
//   capabilities.payment.handlers require the full PaymentHandler set
//   expires_at / quote_expires_at (RFC 3339 when present) - expired never conforms
// Verdict conforms/partial/non_conformant + named fix list.
// $0.002 on Base. Preview at /api/x402/x402-acp-checkout-audit-preview.

const STATUS_ENUM = ["incomplete", "not_ready_for_payment", "requires_escalation", "authentication_required", "ready_for_payment", "pending_approval", "complete_in_progress", "completed", "canceled", "in_progress", "expired"];
const CURRENCY_RE = /^[A-Z]{3}$/;
const VERSION_RE = /^\d{4}-\d{2}-\d{2}$/;
const RFC3339_RE = /^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}/;
const HANDLER_REQUIRED = ["id", "name", "version", "spec", "requires_delegate_payment", "requires_pci_compliance", "psp", "config_schema", "instrument_schemas", "config"];

function maybeParse(x) {
  if (x && typeof x === "object") return x;
  try {
    return JSON.parse(String(x ?? ""));
  } catch {
    return null;
  }
}

function parseEpoch(rfc) {
  const t = Date.parse(String(rfc));
  return Number.isNaN(t) ? null : Math.floor(t / 1000);
}

export function auditAcpCheckout(input) {
  const s = maybeParse(input);
  if (!s || typeof s !== "object") {
    return { verdict: "invalid_json", score: { passed: 0, total: 1, ratio: 0 }, missing: ["parse the checkout session JSON"], flags: { parsed: false }, notes: [] };
  }
  const flags = { parsed: true };
  const missing = [];
  const notes = [];

  flags.id_present = typeof s.id === "string" && s.id.length > 0;
  if (!flags.id_present) missing.push("id: session id is required on every response");

  const status = String(s.status || "").trim();
  flags.status_valid = STATUS_ENUM.includes(status);
  if (!flags.status_valid) missing.push(`status must be one of the 11 spec values (${STATUS_ENUM.join(", ")}); got ${status || "(none)"}`);
  if (status === "completed" && !s.order) {
    notes.push("status completed without an order object: the spec expects the completed session to echo the order");
  }
  if (status === "requires_escalation" && !s.continue_url) {
    notes.push("requires_escalation usually needs continue_url so the buyer can finish the step out of band");
  }

  flags.currency_valid = CURRENCY_RE.test(String(s.currency || ""));
  if (!flags.currency_valid) missing.push(`currency must be an ISO 4217 code (three uppercase letters); got ${s.currency || "(none)"}`);

  const proto = s.protocol && typeof s.protocol === "object" ? s.protocol : null;
  flags.protocol_version_valid = Boolean(proto) && VERSION_RE.test(String(proto.version || ""));
  if (!flags.protocol_version_valid) missing.push("protocol.version must carry the ACP protocol version in YYYY-MM-DD format (spec 2026-04-17)");
  else if (proto.version < "2025-09-29") notes.push(`protocol.version ${proto.version} predates the first stable spec release`);

  const items = Array.isArray(s.line_items) ? s.line_items : [];
  flags.line_items_present = items.length > 0;
  if (!flags.line_items_present) missing.push("line_items must not be empty on an authoritative cart response");
  items.forEach((li, i) => {
    const it = li && typeof li === "object" ? li.item : null;
    if (!li?.id) missing.push(`line_items[${i}].id is required`);
    if (!it?.id) missing.push(`line_items[${i}].item.id is required`);
    if (!Number.isInteger(li?.quantity) || li.quantity <= 0) missing.push(`line_items[${i}].quantity must be a positive integer`);
    if (!Array.isArray(li?.totals) || li.totals.length === 0) missing.push(`line_items[${i}].totals must be present`);
  });

  const totals = Array.isArray(s.totals) ? s.totals : [];
  flags.totals_present = totals.length > 0;
  if (!flags.totals_present) missing.push("totals must be present on an authoritative cart response");
  totals.forEach((t, i) => {
    if (!t?.type || !t?.display_text) missing.push(`totals[${i}] requires type and display_text`);
    if (!Number.isInteger(t?.amount)) missing.push(`totals[${i}].amount must be an integer in minor currency units (e.g. 100 cents for $1.00)`);
  });

  const fos = Array.isArray(s.fulfillment_options) ? s.fulfillment_options : [];
  flags.fulfillment_options_present = fos.length > 0;
  if (!flags.fulfillment_options_present) missing.push("fulfillment_options must be present (agents render delivery choices from it)");
  fos.forEach((o, i) => {
    if (!o?.type || !o?.id || !o?.title) missing.push(`fulfillment_options[${i}] requires type, id and title`);
    if (!Array.isArray(o?.totals) || o.totals.length === 0) missing.push(`fulfillment_options[${i}].totals must be present`);
  });

  const msgs = Array.isArray(s.messages) ? s.messages : [];
  flags.messages_field_present = Array.isArray(s.messages);
  if (!flags.messages_field_present) missing.push("messages must be present (an empty array is valid)");
  msgs.forEach((m, i) => {
    if (!m?.type || !m?.content_type || m?.content === undefined) missing.push(`messages[${i}] requires type, content_type and content`);
  });

  const links = Array.isArray(s.links) ? s.links : [];
  flags.links_field_present = Array.isArray(s.links);
  if (!flags.links_field_present) missing.push("links must be present (an empty array is valid)");
  links.forEach((l, i) => {
    if (!l?.type || !l?.url) missing.push(`links[${i}] requires type and url`);
  });

  const caps = s.capabilities && typeof s.capabilities === "object" ? s.capabilities : null;
  flags.capabilities_present = Boolean(caps);
  if (!flags.capabilities_present) missing.push("capabilities is required (payment + interventions + extensions declaration)");
  const handlers = caps && Array.isArray(caps.payment?.handlers) ? caps.payment.handlers : [];
  flags.payment_handlers_present = handlers.length > 0;
  if (flags.capabilities_present && !flags.payment_handlers_present) missing.push("capabilities.payment.handlers must declare at least one payment handler");
  handlers.forEach((h, i) => {
    const miss = HANDLER_REQUIRED.filter((k) => h?.[k] === undefined);
    if (miss.length) missing.push(`capabilities.payment.handlers[${i}] missing required fields: ${miss.join(", ")}`);
    if (h?.requires_delegate_payment === true && !h?.spec) missing.push(`capabilities.payment.handlers[${i}]: requires_delegate_payment true demands the delegate_payment spec URI`);
  });

  for (const k of ["expires_at", "quote_expires_at", "created_at", "updated_at"]) {
    const v = s[k];
    flags[`${k}_valid`] = v === undefined || (typeof v === "string" && RFC3339_RE.test(v));
    if (!flags[`${k}_valid`]) missing.push(`${k} must be an RFC 3339 timestamp when present`);
  }
  const exp = s.expires_at ? parseEpoch(s.expires_at) : null;
  flags.not_expired = exp === null ? true : exp > Math.floor(Date.now() / 1000);
  if (exp !== null && !flags.not_expired) missing.push("checkout session expired (expires_at is in the past)");

  const signals = Object.entries(flags);
  const total = signals.length || 1;
  const passed = signals.filter(([, v]) => Boolean(v)).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;
  const hardFail = !flags.id_present || !flags.status_valid || !flags.currency_valid || !flags.line_items_present || !flags.totals_present || !flags.capabilities_present;
  const verdict = hardFail ? "non_conformant" : missing.length === 0 ? "conforms" : "partial";
  return { verdict, score: { passed, total, ratio }, flags, missing, notes };
}

export const acpCheckoutAuditTool = {
  slug: "x402-acp-checkout-audit",
  path: "/api/x402/x402-acp-checkout-audit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno ACP Checkout Audit",
  tags: ["payments", "ai-agents", "standards"],
  description:
    "x402-acp-checkout-audit: grade an ACP checkout session, the object a business returns so an AI agent can render checkout and pay (Agentic Commerce Protocol by OpenAI and Stripe, behind Instant Checkout in ChatGPT). Checks the 2026-04-17 schema requirements: id, 11-value status enum, ISO 4217 currency, protocol version, line_items, minor-unit totals, fulfillment options, messages, links, payment handlers, RFC 3339 expiry (expired never conforms). Verdict plus a named fix list. $0.002 on Base.",
  params: {
    session: { description: "the ACP CheckoutSession object (JSON string or object)" },
  },
  required: ["session"],
  exampleQuery: { session: "{\"id\":\"csn_1\",\"protocol\":{\"version\":\"2026-04-17\"},\"status\":\"ready_for_payment\",\"currency\":\"USD\",\"line_items\":[{\"id\":\"li_1\",\"item\":{\"id\":\"sku_1\"},\"quantity\":1,\"totals\":[{\"type\":\"subtotal\",\"display_text\":\"Subtotal\",\"amount\":1000}]}],\"totals\":[{\"type\":\"total\",\"display_text\":\"Total\",\"amount\":1000}],\"fulfillment_options\":[{\"type\":\"shipping\",\"id\":\"ship_1\",\"title\":\"Standard\",\"totals\":[{\"type\":\"total\",\"display_text\":\"Total\",\"amount\":0}]}],\"messages\":[],\"links\":[{\"type\":\"terms_of_use\",\"url\":\"https://example.com/terms\"}],\"capabilities\":{\"payment\":{\"handlers\":[{\"id\":\"stripe_card\",\"name\":\"Stripe Card\",\"version\":\"1.0\",\"spec\":\"https://example.com/spec\",\"requires_delegate_payment\":false,\"requires_pci_compliance\":true,\"psp\":\"stripe\",\"config_schema\":\"https://example.com/schema\",\"instrument_schemas\":[],\"config\":{}}]}},\"expires_at\":\"2027-01-01T00:00:00Z\"}" },
  outputSchema: {
    type: "object",
    properties: { verdict: { type: "string" }, score: { type: "object" }, "mode": { "type": "string" }, "flags": { "type": "object" }, "missing": { "type": "array" }, "notes": { "type": "array" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "session",
      "verdict": "conforms",
      "score": {
        "passed": 17,
        "total": 17,
        "ratio": 1
      },
      "flags": {
        "parsed": true,
        "id_present": true,
        "status_valid": true,
        "currency_valid": true,
        "protocol_version_valid": true,
        "line_items_present": true,
        "totals_present": true,
        "fulfillment_options_present": true,
        "messages_field_present": true,
        "links_field_present": true,
        "capabilities_present": true,
        "payment_handlers_present": true,
        "expires_at_valid": true,
        "quote_expires_at_valid": true,
        "created_at_valid": true,
        "updated_at_valid": true,
        "not_expired": true
      },
      "missing": [],
      "notes": [],
      "fix_list": [
        "no fixes needed: meets the ACP 2026-04-17 checks we run"
      ],
      "headline": "ACP checkout session: conforms (17/17 signals)",
      "action": "structure verifies; agents can render and pay this checkout - re-audit after any schema change",
      "source_note": "graded against the public ACP checkout JSON schema, spec version 2026-04-17 (https://github.com/agentic-commerce-protocol/agentic-commerce-protocol, maintained by OpenAI and Stripe)",
      "context_note": "ACP is the checkout protocol behind Instant Checkout in ChatGPT; pairs with our UCP (Google) and AP2 (payments) checkers",
      "money_note": "one 0.002 USDC audit tells you whether an OpenAI-surface agent can actually complete a purchase from your checkout"
    },
  validate(q) {
    const raw = q?.session;
    if (raw === undefined || String(raw).trim() === "") return { ok: false, error: "SESSION_REQUIRED" };
    if (!maybeParse(raw)) return { ok: false, error: "BAD_JSON_INPUT" };
    return { ok: true, value: { session: raw } };
  },
  async run(v) {
    const r = auditAcpCheckout(v.session);
    return {
      ok: true,
      result: {
        mode: "session",
        verdict: r.verdict,
        score: r.score,
        flags: r.flags,
        missing: r.missing,
        notes: r.notes,
        fix_list: r.missing.length > 0 ? r.missing : ["no fixes needed: meets the ACP 2026-04-17 checks we run"],
        headline: `ACP checkout session: ${r.verdict} (${r.score.passed}/${r.score.total} signals${r.missing.length ? `; ${r.missing.length} fix(es)` : ""})`,
        action:
          r.verdict === "conforms"
            ? "structure verifies; agents can render and pay this checkout - re-audit after any schema change"
            : `bring it to conformance: ${r.missing.slice(0, 3).join("; ")}`,
        source_note: "graded against the public ACP checkout JSON schema, spec version 2026-04-17 (https://github.com/agentic-commerce-protocol/agentic-commerce-protocol, maintained by OpenAI and Stripe)",
        context_note: "ACP is the checkout protocol behind Instant Checkout in ChatGPT; pairs with our UCP (Google) and AP2 (payments) checkers",
        money_note: "one 0.002 USDC audit tells you whether an OpenAI-surface agent can actually complete a purchase from your checkout",
      },
    };
  },
};
