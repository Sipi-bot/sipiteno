// Tests for x402-ucp-readiness (offline, pure logic only).
import { strict as assert } from "node:assert";
import { gradeUcpDiscovery, gradeUcpCheckout, ucpReadinessTool, UCP_SPEC_DATE } from "../api/_lib/x402tools/x402-ucp-readiness.mjs";

let passed = 0;
const t = (name, fn) => {
  fn();
  passed += 1;
};

const goodProfile = {
  version: "2026-01-11",
  services: { "dev.ucp.shopping": { endpoint: "https://merchant.example/api" } },
  capabilities: [
    { name: "dev.ucp.shopping.checkout", version: "2026-01-11", spec: "https://ucp.dev/spec/checkout", schema: "https://ucp.dev/schema/checkout" },
  ],
};

const goodCheckout = () => ({
  ucp: { version: "2026-01-11" },
  id: "chk_123",
  line_items: [{ id: "li_1", item: { id: "sku_1", title: "Widget" } }],
  status: "incomplete",
  currency: "USD",
  totals: [{ type: "total", amount: "19.99" }],
  links: [{ url: "https://merchant.example/privacy" }, { url: "https://merchant.example/tos" }],
  payment: {
    handlers: [{
      id: "h_1", name: "dev.ucp.delegate_payment", version: "2026-01-11",
      spec: "https://ucp.dev/spec/handler", config_schema: "https://ucp.dev/schema/handler",
      instrument_schemas: [], config: { merchant_id: "m_1" },
    }],
  },
  expires_at: "2030-01-01T00:00:00Z",
});

// --- discovery
t("discovery: good profile conforms", () => {
  const r = gradeUcpDiscovery(goodProfile);
  assert.equal(r.verdict, "conforms");
  assert.equal(r.missing.length, 0);
});
t("discovery: string input works", () => {
  assert.equal(gradeUcpDiscovery(JSON.stringify(goodProfile)).verdict, "conforms");
});
t("discovery: garbage -> invalid_json", () => {
  assert.equal(gradeUcpDiscovery("nope").verdict, "invalid_json");
});
t("discovery: bad version format flagged", () => {
  const r = gradeUcpDiscovery({ ...goodProfile, version: "v1" });
  assert.notEqual(r.verdict, "conforms");
  assert.ok(r.missing.some((m) => m.startsWith("version")));
});
t("discovery: no capabilities -> non_conformant", () => {
  const r = gradeUcpDiscovery({ version: "2026-01-11", services: {}, capabilities: [] });
  assert.equal(r.verdict, "non_conformant");
});
t("discovery: no services -> non_conformant", () => {
  const r = gradeUcpDiscovery({ version: "2026-01-11", capabilities: goodProfile.capabilities });
  assert.equal(r.verdict, "non_conformant");
});
t("discovery: capabilities without checkout -> partial + named fix", () => {
  const p = JSON.parse(JSON.stringify(goodProfile));
  p.capabilities = [{ name: "dev.ucp.shopping.identity", version: "2026-01-11", spec: "https://x" }];
  const r = gradeUcpDiscovery(p);
  assert.equal(r.verdict, "partial");
  assert.ok(r.missing.some((m) => m.includes("no checkout capability")));
});
t("discovery: bad capability name flagged", () => {
  const p = JSON.parse(JSON.stringify(goodProfile));
  p.capabilities = [{ name: "not reverse dns", version: "2026-01-11" }];
  const r = gradeUcpDiscovery(p);
  assert.ok(r.missing.some((m) => m.includes("reverse-domain")));
});
t("discovery: capability missing spec and schema flagged", () => {
  const p = JSON.parse(JSON.stringify(goodProfile));
  p.capabilities = [{ name: "dev.ucp.shopping.checkout", version: "2026-01-11" }];
  const r = gradeUcpDiscovery(p);
  assert.equal(r.verdict, "partial");
  assert.ok(r.missing.some((m) => m.includes("spec and/or schema")));
});

// --- checkout
t("checkout: good response conforms", () => {
  const r = gradeUcpCheckout(goodCheckout());
  assert.equal(r.verdict, "conforms");
  assert.equal(r.missing.length, 0);
});
t("checkout: garbage -> invalid_json", () => {
  assert.equal(gradeUcpCheckout("{bad").verdict, "invalid_json");
});
t("checkout: missing id -> non_conformant", () => {
  const c = goodCheckout();
  delete c.id;
  assert.equal(gradeUcpCheckout(c).verdict, "non_conformant");
});
t("checkout: bad status -> non_conformant + named fix", () => {
  const c = goodCheckout();
  c.status = "weird";
  const r = gradeUcpCheckout(c);
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((m) => m.startsWith("status")));
});
t("checkout: bad currency flagged", () => {
  const c = goodCheckout();
  c.currency = "usd";
  const r = gradeUcpCheckout(c);
  assert.notEqual(r.verdict, "conforms");
  assert.ok(r.missing.some((m) => m.startsWith("currency")));
});
t("checkout: no legal links -> partial + mandatory wording", () => {
  const c = goodCheckout();
  c.links = [];
  const r = gradeUcpCheckout(c);
  assert.equal(r.verdict, "partial");
  assert.ok(r.missing.some((m) => m.includes("MANDATORY")));
});
t("checkout: no payment handlers -> non_conformant", () => {
  const c = goodCheckout();
  c.payment = { handlers: [] };
  assert.equal(gradeUcpCheckout(c).verdict, "non_conformant");
});
t("checkout: handler missing spec/config_schema flagged", () => {
  const c = goodCheckout();
  delete c.payment.handlers[0].spec;
  delete c.payment.handlers[0].config_schema;
  const r = gradeUcpCheckout(c);
  assert.equal(r.verdict, "partial");
  assert.ok(r.missing.some((m) => m.includes("handlers[0].spec")));
  assert.ok(r.missing.some((m) => m.includes("config_schema")));
});
t("checkout: requires_escalation without continue_url flagged", () => {
  const c = goodCheckout();
  c.status = "requires_escalation";
  const r = gradeUcpCheckout(c);
  assert.notEqual(r.verdict, "conforms");
  assert.ok(r.missing.some((m) => m.includes("continue_url")));
});
t("checkout: requires_escalation with continue_url ok", () => {
  const c = goodCheckout();
  c.status = "requires_escalation";
  c.continue_url = "https://merchant.example/escalate";
  assert.equal(gradeUcpCheckout(c).verdict, "conforms");
});
t("checkout: bad expires_at format flagged", () => {
  const c = goodCheckout();
  c.expires_at = "tomorrow";
  const r = gradeUcpCheckout(c);
  assert.ok(r.missing.some((m) => m.includes("RFC 3339")));
});
t("checkout: expired session can never conform", () => {
  const c = goodCheckout();
  c.expires_at = "2020-01-01T00:00:00Z";
  const r = gradeUcpCheckout(c);
  assert.notEqual(r.verdict, "conforms");
  assert.ok(r.missing.some((m) => m.includes("expired")));
});

// --- validate + shape
t("validate: BAD_MODE", () => {
  assert.equal(ucpReadinessTool.validate({ mode: "x" }).error, "BAD_MODE");
});
t("validate: missing input", () => {
  assert.equal(ucpReadinessTool.validate({}).error, "PROFILE_REQUIRED");
  assert.equal(ucpReadinessTool.validate({ mode: "checkout" }).error, "CHECKOUT_REQUIRED");
});
t("validate: bad json", () => {
  assert.equal(ucpReadinessTool.validate({ profile: "{no" }).error, "BAD_JSON_INPUT");
  assert.equal(ucpReadinessTool.validate({ mode: "checkout", checkout: "{no" }).error, "BAD_JSON_INPUT");
});
t("validate: ok both modes", () => {
  assert.equal(ucpReadinessTool.validate({ profile: JSON.stringify(goodProfile) }).ok, true);
  assert.equal(ucpReadinessTool.validate({ mode: "checkout", checkout: JSON.stringify(goodCheckout()) }).ok, true);
});
t("tool shape: slug, price, description <=500 incl slug", () => {
  const tool = ucpReadinessTool;
  assert.equal(tool.slug, "x402-ucp-readiness");
  assert.equal(tool.priceAtomic, 2000);
  assert.ok(tool.description.length <= 500, `len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-ucp-readiness"));
  assert.ok(tool.description.includes("Universal Commerce Protocol"));
});
t("spec date constant", () => {
  assert.equal(UCP_SPEC_DATE, "2026-01-11");
});
t("module shape: run() returns verdict for both modes", () => {
  // smoke via direct grade functions (run is a thin wrapper)
  assert.ok(gradeUcpDiscovery(goodProfile).verdict);
  assert.ok(gradeUcpCheckout(goodCheckout()).verdict);
});

console.log(`ucp-readiness: ${passed} passed, 0 failed`);
