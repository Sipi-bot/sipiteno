// Tests for x402-ap2-mandate-audit (offline, pure logic only).
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { auditAp2Mandate, auditAp2Receipt, ap2MandateAuditTool } from "../api/_lib/x402tools/x402-ap2-mandate-audit.mjs";

let passed = 0;
const t = (name, fn) => {
  fn();
  passed += 1;
};
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sha256b64u = (s) => createHash("sha256").update(String(s)).digest("base64url");

function mkJwt(alg = "ES256", payloadExtra = {}) {
  const header = b64u({ alg, typ: "example+sd-jwt", kid: "merchant-key-1" });
  const payload = b64u({ iss: "merchant.example", line_items: [{ id: "sku_1", quantity: 1 }], ...payloadExtra });
  return `${header}.${payload}.MEUCIQsig`;
}
function mkClosedMandate(jwt = mkJwt()) {
  return {
    vct: "mandate.checkout",
    checkout_jwt: jwt,
    checkout_hash: sha256b64u(jwt),
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
}

// --- mandate
t("closed mandate with valid hash conforms", () => {
  const r = auditAp2Mandate(mkClosedMandate());
  assert.equal(r.verdict, "conforms");
  assert.equal(r.missing.length, 0);
  assert.equal(r.flags.mandate_kind, "closed");
});
t("string input works", () => {
  assert.equal(auditAp2Mandate(JSON.stringify(mkClosedMandate())).verdict, "conforms");
});
t("garbage -> invalid_json", () => {
  assert.equal(auditAp2Mandate("nope").verdict, "invalid_json");
});
t("unknown vct -> non_conformant", () => {
  const m = mkClosedMandate();
  m.vct = "mandate.payment";
  const r = auditAp2Mandate(m);
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((x) => x.includes("vct")));
});
t("versioned vct accepted", () => {
  const m = mkClosedMandate();
  m.vct = "mandate.checkout.1";
  assert.equal(auditAp2Mandate(m).verdict, "conforms");
});
t("tampered checkout_jwt -> hash binding caught", () => {
  const m = mkClosedMandate();
  m.checkout_jwt = mkJwt("ES256", { swapped: "different-checkout" });
  const r = auditAp2Mandate(m);
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((x) => x.includes("tampered")));
});
t("missing checkout_hash on closed -> non_conformant", () => {
  const m = mkClosedMandate();
  delete m.checkout_hash;
  const r = auditAp2Mandate(m);
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((x) => x.includes("checkout_hash")));
});
t("bad jwt shape named", () => {
  const m = { vct: "mandate.checkout", checkout_jwt: "not-a-jwt", checkout_hash: "abc" };
  const r = auditAp2Mandate(m);
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((x) => x.includes("checkout_jwt")));
});
t("Ed25519 alg flagged in notes", () => {
  const m = mkClosedMandate(mkJwt("Ed25519"));
  const r = auditAp2Mandate(m);
  assert.equal(r.flags.jwt_alg_nondeterministic, false);
  assert.ok(r.notes.some((n) => n.includes("Ed25519")));
});
t("ES256 alg noted as ok", () => {
  const r = auditAp2Mandate(mkClosedMandate());
  assert.equal(r.flags.jwt_alg_nondeterministic, true);
});
t("expired mandate never conforms", () => {
  const m = mkClosedMandate();
  m.exp = Math.floor(Date.now() / 1000) - 10;
  const r = auditAp2Mandate(m);
  assert.notEqual(r.verdict, "conforms");
  assert.ok(r.missing.some((x) => x.includes("expired")));
});
t("exp before iat named", () => {
  const m = mkClosedMandate();
  m.iat = 2000000000;
  m.exp = 1999999999;
  const r = auditAp2Mandate(m);
  assert.ok(r.missing.some((x) => x.includes("exp must be after iat")));
});
t("open mandate with constraints conforms", () => {
  const m = {
    vct: "mandate.checkout.open.1",
    checkout_jwt: mkJwt(),
    constraints: [
      { type: "checkout.allowed_merchants", allowed: [{ name: "Merchant Choice", website: "https://merchant-choice.com" }] },
      { type: "checkout.line_items", items: [{ id: "shoe", acceptable_items: [{ id: "BAB1234", title: "Red" }], quantity: 1 }] },
    ],
    exp: Math.floor(Date.now() / 1000) + 600,
  };
  const r = auditAp2Mandate(m);
  assert.equal(r.verdict, "conforms");
  assert.equal(r.flags.mandate_kind, "open");
});
t("open mandate without constraints -> partial", () => {
  const m = { vct: "mandate.checkout.open", checkout_jwt: mkJwt() };
  const r = auditAp2Mandate(m);
  assert.equal(r.verdict, "partial");
  assert.ok(r.missing.some((x) => x.includes("constraints")));
});
t("line_items constraint bad entries named", () => {
  const m = {
    vct: "mandate.checkout.open",
    checkout_jwt: mkJwt(),
    constraints: [{ type: "checkout.line_items", items: [{ id: "", acceptable_items: [], quantity: 0 }] }],
  };
  const r = auditAp2Mandate(m);
  assert.ok(r.missing.some((x) => x.includes("items[0].acceptable_items")));
  assert.ok(r.missing.some((x) => x.includes("quantity")));
});

// --- receipt
t("good receipt conforms", () => {
  const r = auditAp2Receipt({ status: "Success", iss: "merchant.example", iat: 1700000000, reference: "hash123", order_id: "ord_1" });
  assert.equal(r.verdict, "conforms");
});
t("error receipt needs error code", () => {
  const r = auditAp2Receipt({ status: "Error", iss: "merchant.example", iat: 1700000000, reference: "h" });
  assert.equal(r.verdict, "partial");
  assert.ok(r.missing.some((x) => x.includes("error code")));
});
t("bad status -> non_conformant", () => {
  const r = auditAp2Receipt({ status: "maybe", iss: "i", iat: 1, reference: "h" });
  assert.equal(r.verdict, "non_conformant");
});
t("missing reference named", () => {
  const r = auditAp2Receipt({ status: "Success", iss: "i", iat: 1 });
  assert.ok(r.missing.some((x) => x.includes("reference")));
});
t("receipt garbage -> invalid_json", () => {
  assert.equal(auditAp2Receipt("{no").verdict, "invalid_json");
});

// --- validate + shape
t("validate: BAD_MODE", () => {
  assert.equal(ap2MandateAuditTool.validate({ mode: "x" }).error, "BAD_MODE");
});
t("validate: required inputs", () => {
  assert.equal(ap2MandateAuditTool.validate({}).error, "MANDATE_REQUIRED");
  assert.equal(ap2MandateAuditTool.validate({ mode: "receipt" }).error, "RECEIPT_REQUIRED");
});
t("validate: bad json", () => {
  assert.equal(ap2MandateAuditTool.validate({ mandate: "{no" }).error, "BAD_JSON_INPUT");
});
t("validate: ok both modes", () => {
  assert.equal(ap2MandateAuditTool.validate({ mandate: JSON.stringify(mkClosedMandate()) }).ok, true);
  assert.equal(ap2MandateAuditTool.validate({ mode: "receipt", receipt: JSON.stringify({ status: "Success", iss: "i", iat: 1, reference: "h" }) }).ok, true);
});
t("tool shape: slug, price, description <=500 incl slug", () => {
  const tool = ap2MandateAuditTool;
  assert.equal(tool.slug, "x402-ap2-mandate-audit");
  assert.equal(tool.priceAtomic, 2000);
  assert.ok(tool.description.length <= 500, `len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-ap2-mandate-audit"));
  assert.ok(tool.description.includes("Agent Payments Protocol"));
});

console.log(`ap2-mandate-audit: ${passed} passed, 0 failed`);
