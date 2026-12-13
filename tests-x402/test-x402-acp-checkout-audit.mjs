// Tests for x402-acp-checkout-audit (offline, pure logic only).
import { strict as assert } from "node:assert";
import { acpCheckoutAuditTool, auditAcpCheckout } from "../api/_lib/x402tools/x402-acp-checkout-audit.mjs";

let passed = 0;
const t = (name, fn) => {
  fn();
  passed += 1;
};
const nowIso = () => new Date(Date.now() + 3600_000).toISOString();

function mkSession(overrides = {}) {
  return {
    id: "csn_1",
    protocol: { version: "2026-04-17" },
    status: "ready_for_payment",
    currency: "USD",
    line_items: [{ id: "li_1", item: { id: "sku_1" }, quantity: 1, totals: [{ type: "subtotal", display_text: "Subtotal", amount: 1000 }] }],
    totals: [{ type: "total", display_text: "Total", amount: 1000 }],
    fulfillment_options: [{ type: "shipping", id: "ship_1", title: "Standard", totals: [{ type: "total", display_text: "Total", amount: 0 }] }],
    messages: [],
    links: [{ type: "terms_of_use", url: "https://example.com/terms" }],
    capabilities: { payment: { handlers: [{
      id: "stripe_card", name: "Stripe Card", version: "1.0", spec: "https://example.com/spec",
      requires_delegate_payment: false, requires_pci_compliance: true, psp: "stripe",
      config_schema: "https://example.com/schema", instrument_schemas: [], config: {},
    }] } },
    expires_at: nowIso(),
    ...overrides,
  };
}

t("good session conforms", () => {
  const r = auditAcpCheckout(mkSession());
  assert.equal(r.verdict, "conforms");
  assert.equal(r.missing.length, 0);
});
t("string input works", () => {
  assert.equal(auditAcpCheckout(JSON.stringify(mkSession())).verdict, "conforms");
});
t("garbage -> invalid_json", () => {
  assert.equal(auditAcpCheckout("nope").verdict, "invalid_json");
});
t("bogus status -> non_conformant", () => {
  const r = auditAcpCheckout(mkSession({ status: "bogus" }));
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((m) => m.includes("11 spec values")));
});
t("all 11 statuses accepted", () => {
  for (const st of ["incomplete", "not_ready_for_payment", "requires_escalation", "authentication_required", "ready_for_payment", "pending_approval", "complete_in_progress", "completed", "canceled", "in_progress", "expired"]) {
    const r = auditAcpCheckout(mkSession({ status: st }));
    assert.ok(!r.missing.some((m) => m.includes("status")), `status ${st} should pass`);
  }
});
t("completed without order noted", () => {
  const r = auditAcpCheckout(mkSession({ status: "completed" }));
  assert.ok(r.notes.some((n) => n.includes("order object")));
});
t("requires_escalation without continue_url noted", () => {
  const r = auditAcpCheckout(mkSession({ status: "requires_escalation" }));
  assert.ok(r.notes.some((n) => n.includes("continue_url")));
});
t("bad currency named", () => {
  const r = auditAcpCheckout(mkSession({ currency: "usd" }));
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((m) => m.includes("ISO 4217")));
});
t("missing protocol version named", () => {
  const r = auditAcpCheckout(mkSession({ protocol: undefined }));
  assert.ok(r.missing.some((m) => m.includes("protocol.version")));
});
t("pre-stable protocol version noted", () => {
  const r = auditAcpCheckout(mkSession({ protocol: { version: "2025-01-01" } }));
  assert.ok(r.notes.some((n) => n.includes("predates")));
});
t("line item holes named", () => {
  const r = auditAcpCheckout(mkSession({ line_items: [{ item: {}, quantity: 0, totals: [] }] }));
  assert.ok(r.missing.some((m) => m.includes("line_items[0].id")));
  assert.ok(r.missing.some((m) => m.includes("line_items[0].item.id")));
  assert.ok(r.missing.some((m) => m.includes("quantity")));
  assert.ok(r.missing.some((m) => m.includes("line_items[0].totals")));
});
t("decimal total amount named", () => {
  const r = auditAcpCheckout(mkSession({ totals: [{ type: "total", display_text: "Total", amount: 10.5 }] }));
  assert.ok(r.missing.some((m) => m.includes("minor currency units")));
});
t("empty fulfillment_options named", () => {
  const r = auditAcpCheckout(mkSession({ fulfillment_options: [] }));
  assert.ok(r.missing.some((m) => m.includes("fulfillment_options")));
});
t("bad link named", () => {
  const r = auditAcpCheckout(mkSession({ links: [{ type: "terms_of_use" }] }));
  assert.ok(r.missing.some((m) => m.includes("links[0]")));
});
t("empty messages and links are valid", () => {
  const r = auditAcpCheckout(mkSession({ messages: [], links: [] }));
  assert.equal(r.verdict, "conforms");
});
t("handler missing required fields enumerated", () => {
  const s = mkSession();
  s.capabilities.payment.handlers = [{ id: "h", name: "H" }];
  const r = auditAcpCheckout(s);
  assert.ok(r.missing.some((m) => m.includes("version, spec, requires_delegate_payment")));
});
t("delegate payment without spec named", () => {
  const s = mkSession();
  s.capabilities.payment.handlers[0].requires_delegate_payment = true;
  s.capabilities.payment.handlers[0].spec = undefined;
  const r = auditAcpCheckout(s);
  assert.ok(r.missing.some((m) => m.includes("delegate_payment spec URI")));
});
t("missing capabilities -> non_conformant", () => {
  const r = auditAcpCheckout(mkSession({ capabilities: undefined }));
  assert.equal(r.verdict, "non_conformant");
});
t("bad timestamp named", () => {
  const r = auditAcpCheckout(mkSession({ expires_at: "tomorrow" }));
  assert.ok(r.missing.some((m) => m.includes("RFC 3339")));
});
t("expired session never conforms", () => {
  const r = auditAcpCheckout(mkSession({ expires_at: new Date(Date.now() - 60_000).toISOString() }));
  assert.notEqual(r.verdict, "conforms");
  assert.ok(r.missing.some((m) => m.includes("expired")));
});
t("no expires_at is fine", () => {
  const r = auditAcpCheckout(mkSession({ expires_at: undefined }));
  assert.equal(r.verdict, "conforms");
});
t("validate: missing / bad json / ok", () => {
  assert.equal(acpCheckoutAuditTool.validate({}).error, "SESSION_REQUIRED");
  assert.equal(acpCheckoutAuditTool.validate({ session: "{no" }).error, "BAD_JSON_INPUT");
  assert.equal(acpCheckoutAuditTool.validate({ session: JSON.stringify(mkSession()) }).ok, true);
});
t("tool shape: slug, price, description <=500 incl slug", () => {
  const tool = acpCheckoutAuditTool;
  assert.equal(tool.slug, "x402-acp-checkout-audit");
  assert.equal(tool.priceAtomic, 2000);
  assert.ok(tool.description.length <= 500, `len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-acp-checkout-audit"));
  assert.ok(tool.description.includes("OpenAI"));
});

console.log(`acp-checkout-audit: ${passed} passed, 0 failed`);
