// Tests for x402-a2a-agent-card-audit (offline: pure grading only).
import { strict as assert } from "node:assert";
import { auditAgentCard, a2aAgentCardAuditTool } from "../api/_lib/x402tools/x402-a2a-agent-card-audit.mjs";

let passed = 0;
const t = (name, fn) => {
  fn();
  passed += 1;
};

// Spec section 8.5 sample card (byte-faithful structure)
function mkCard(overrides = {}) {
  return {
    name: "Example Agent",
    description: "An example agent that echoes messages.",
    supportedInterfaces: [{ url: "https://example.com/a2a/v1", protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
    version: "1.0.0",
    capabilities: { streaming: false, pushNotifications: false, extensions: [] },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [{ id: "echo", name: "Echo", description: "Echoes the input.", tags: ["echo"] }],
    ...overrides,
  };
}

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

t("spec sample card conforms", () => {
  const r = auditAgentCard(mkCard());
  assert.equal(r.verdict, "conforms");
  assert.equal(r.missing.length, 0);
});
t("garbage -> invalid_json", () => {
  assert.equal(auditAgentCard("nope").verdict, "invalid_json");
});
t("empty object -> non_conformant with named holes", () => {
  const r = auditAgentCard({});
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((m) => m.includes("name")));
  assert.ok(r.missing.some((m) => m.includes("supportedInterfaces")));
});
t("interface holes named", () => {
  const r = auditAgentCard(mkCard({ supportedInterfaces: [{ url: "http://x.com/a2a" }] }));
  assert.ok(r.missing.some((m) => m.includes("https URL")));
  assert.ok(r.missing.some((m) => m.includes("protocolBinding")));
  assert.ok(r.missing.some((m) => m.includes("protocolVersion")));
});
t("custom binding noted, not failed", () => {
  const r = auditAgentCard(mkCard({ supportedInterfaces: [{ url: "https://x.com/a2a", protocolBinding: "MYCUSTOM", protocolVersion: "1.0" }] }));
  assert.notEqual(r.verdict, "non_conformant");
  assert.ok(r.notes.some((n) => n.includes("custom binding")));
});
t("missing capabilities -> non_conformant", () => {
  const r = auditAgentCard(mkCard({ capabilities: undefined }));
  assert.equal(r.verdict, "non_conformant");
});
t("empty modes named", () => {
  const r = auditAgentCard(mkCard({ defaultInputModes: [] }));
  assert.ok(r.missing.some((m) => m.includes("defaultInputModes")));
});
t("skill holes named", () => {
  const r = auditAgentCard(mkCard({ skills: [{ id: "s1" }] }));
  assert.ok(r.missing.some((m) => m.includes("skills[0].name")));
  assert.ok(r.missing.some((m) => m.includes("skills[0].tags")));
});
t("no skills -> non_conformant", () => {
  const r = auditAgentCard(mkCard({ skills: [] }));
  assert.equal(r.verdict, "non_conformant");
});
t("good signature passes with JOSE note-free path", () => {
  const prot = b64u({ alg: "ES256", typ: "JOSE", kid: "key-1" });
  const r = auditAgentCard(mkCard({ signatures: [{ protected: prot, signature: "MEUCIQsig" }] }));
  assert.equal(r.verdict, "conforms");
  assert.ok(!r.missing.some((m) => m.includes("signatures")));
});
t("missing kid named", () => {
  const prot = b64u({ alg: "ES256", typ: "JOSE" });
  const r = auditAgentCard(mkCard({ signatures: [{ protected: prot, signature: "MEUCIQsig" }] }));
  assert.ok(r.missing.some((m) => m.includes("alg and kid")));
});
t("undecodable protected named", () => {
  const prot = Buffer.from("not json at all").toString("base64url");
  const r = auditAgentCard(mkCard({ signatures: [{ protected: prot, signature: "MEUCIQsig" }] }));
  assert.ok(r.missing.some((m) => m.includes("does not decode")));
});
t("malformed signature entry named", () => {
  const r = auditAgentCard(mkCard({ signatures: [{ protected: "only" }] }));
  assert.ok(r.missing.some((m) => m.includes("signatures entries require")));
});
t("unsigned card noted, still conforms", () => {
  const r = auditAgentCard(mkCard());
  assert.ok(r.notes.some((n) => n.includes("unsigned")));
  assert.equal(r.verdict, "conforms");
});
t("non-https url -> non_conformant", () => {
  const r = auditAgentCard(mkCard({ supportedInterfaces: [{ url: "ftp://x.com", protocolBinding: "JSONRPC", protocolVersion: "1.0" }] }));
  assert.equal(r.verdict, "non_conformant");
});
t("score total derives from flag count", () => {
  const r = auditAgentCard(mkCard());
  assert.equal(r.score.passed, r.score.total);
  assert.ok(r.score.total >= 10);
});

// tool shape + validate
t("validate: BAD_MODE", () => {
  assert.equal(a2aAgentCardAuditTool.validate({ mode: "x" }).error, "BAD_MODE");
});
t("validate: DOMAIN_REQUIRED on discover", () => {
  assert.equal(a2aAgentCardAuditTool.validate({ mode: "discover" }).error, "DOMAIN_REQUIRED");
});
t("validate: discover strips to host", () => {
  const v = a2aAgentCardAuditTool.validate({ mode: "discover", domain: "https://agent.example.com/a2a" });
  assert.equal(v.ok, true);
  assert.equal(v.value.domain, "agent.example.com");
});
t("validate: CARD_REQUIRED and bad json on card mode", () => {
  assert.equal(a2aAgentCardAuditTool.validate({}).error, "CARD_REQUIRED");
  assert.equal(a2aAgentCardAuditTool.validate({ card: "{no" }).error, "BAD_JSON_INPUT");
});
t("validate: ok card mode", () => {
  const v = a2aAgentCardAuditTool.validate({ card: JSON.stringify(mkCard()) });
  assert.equal(v.ok, true);
});
t("tool shape: slug, price, description <=500 incl slug", () => {
  const tool = a2aAgentCardAuditTool;
  assert.equal(tool.slug, "x402-a2a-agent-card-audit");
  assert.equal(tool.priceAtomic, 2000);
  assert.ok(tool.description.length <= 500, `len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-a2a-agent-card-audit"));
  assert.ok(tool.description.includes("Agent2Agent"));
});

console.log(`a2a-agent-card-audit: ${passed} passed, 0 failed`);
