// Tests for x402-cf-gateway-audit (offline, pure logic only).
import { strict as assert } from "node:assert";
import { auditCfGatewayPayload, cfGatewayAuditTool } from "../api/_lib/x402tools/x402-cf-gateway-audit.mjs";
import { Buffer } from "node:buffer";

let passed = 0;
const t = (name, fn) => {
  fn();
  passed += 1;
};

const goodPayload = () => ({
  x402Version: 2,
  resource: { url: "https://api.example.com/premium-data", description: "Premium data", mimeType: "application/json" },
  accepts: [{
    scheme: "exact", network: "eip155:8453", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    amount: "25000", payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", maxTimeoutSeconds: 3600, extra: {},
  }],
});

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");

t("good payload conforms", () => {
  const r = auditCfGatewayPayload(goodPayload());
  assert.equal(r.verdict, "conforms");
  assert.equal(r.missing.length, 0);
});
t("base64 input works and is recorded", () => {
  const r = auditCfGatewayPayload(b64(goodPayload()));
  assert.equal(r.verdict, "conforms");
  assert.equal(r.flags.decoded_from, "base64");
});
t("garbage -> invalid_json", () => {
  assert.equal(auditCfGatewayPayload("not-json-at-all").verdict, "invalid_json");
});
t("wrong version -> non_conformant", () => {
  const p = goodPayload();
  p.x402Version = 1;
  const r = auditCfGatewayPayload(p);
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((m) => m.includes("x402Version must be 2")));
});
t("http resource url -> non_conformant", () => {
  const p = goodPayload();
  p.resource.url = "http://api.example.com/x";
  const r = auditCfGatewayPayload(p);
  assert.equal(r.verdict, "non_conformant");
});
t("no accepts -> non_conformant", () => {
  const p = goodPayload();
  p.accepts = [];
  assert.equal(auditCfGatewayPayload(p).verdict, "non_conformant");
});
t("bad scheme named", () => {
  const p = goodPayload();
  p.accepts[0].scheme = "maybe";
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.some((m) => m.includes('must be "exact"')));
});
t("upto scheme passes but raises settlement note", () => {
  const p = goodPayload();
  p.accepts[0].scheme = "upto";
  const r = auditCfGatewayPayload(p);
  assert.equal(r.missing.length, 0);
  assert.ok(r.settlement_notes.some((n) => n.includes("PAYMENT-SETTLEMENT")));
  assert.ok(r.settlement_notes.some((n) => n.includes("PAYMENT-CONTEXT")));
});
t("non-CAIP2 network named", () => {
  const p = goodPayload();
  p.accepts[0].network = "base";
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.some((m) => m.includes("CAIP-2")));
});
t("known network annotated", () => {
  const r = auditCfGatewayPayload(goodPayload());
  assert.ok(r.network_notes.some((n) => n.includes("Base mainnet")));
});
t("unknown but well-formed network is a note, not a failure", () => {
  const p = goodPayload();
  p.accepts[0].network = "eip155:999999";
  const r = auditCfGatewayPayload(p);
  assert.equal(r.missing.length, 0);
  assert.ok(r.network_notes.some((n) => n.includes("not in our known list")));
});
t("base USDC asset recognized", () => {
  const r = auditCfGatewayPayload(goodPayload());
  assert.ok(r.network_notes.some((n) => n.includes("USDC on Base")));
});
t("decimal amount string rejected", () => {
  const p = goodPayload();
  p.accepts[0].amount = "25.5";
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.some((m) => m.includes("atomic-units")));
});
t("numeric (non-string) amount rejected", () => {
  const p = goodPayload();
  p.accepts[0].amount = 25000;
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.some((m) => m.includes("atomic-units")));
});
t("zero amount rejected", () => {
  const p = goodPayload();
  p.accepts[0].amount = "0";
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.some((m) => m.includes("atomic-units")));
});
t("bad payTo named", () => {
  const p = goodPayload();
  p.accepts[0].payTo = "0x123";
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.some((m) => m.includes("payTo")));
});
t("bad maxTimeoutSeconds named", () => {
  const p = goodPayload();
  p.accepts[0].maxTimeoutSeconds = -1;
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.some((m) => m.includes("maxTimeoutSeconds")));
});
t("missing resource description is a note, not a failure", () => {
  const p = goodPayload();
  delete p.resource.description;
  delete p.resource.mimeType;
  const r = auditCfGatewayPayload(p);
  assert.equal(r.verdict, "conforms");
  assert.ok(r.settlement_notes.some((n) => n.includes("resource.description")));
});
t("multiple accepts all checked", () => {
  const p = goodPayload();
  p.accepts.push({ scheme: "exact", network: "bad!!", asset: null, amount: "x", payTo: "nope", maxTimeoutSeconds: 0 });
  const r = auditCfGatewayPayload(p);
  assert.ok(r.missing.filter((m) => m.includes("accepts[1]")).length >= 4);
});

// validate + shape
t("validate: missing payload", () => {
  assert.equal(cfGatewayAuditTool.validate({}).error, "PAYLOAD_REQUIRED");
});
t("validate: too long payload", () => {
  assert.equal(cfGatewayAuditTool.validate({ payload: "x".repeat(9000) }).error, "PAYLOAD_TOO_LONG");
});
t("validate: ok", () => {
  assert.equal(cfGatewayAuditTool.validate({ payload: b64(goodPayload()) }).ok, true);
});
t("tool shape: slug, price, description <=500 incl slug", () => {
  const tool = cfGatewayAuditTool;
  assert.equal(tool.slug, "x402-cf-gateway-audit");
  assert.equal(tool.priceAtomic, 2000);
  assert.ok(tool.description.length <= 500, `len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-cf-gateway-audit"));
  assert.ok(tool.description.includes("Monetization Gateway"));
});

console.log(`cf-gateway-audit: ${passed} passed, 0 failed`);
