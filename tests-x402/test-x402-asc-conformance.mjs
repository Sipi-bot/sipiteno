// Tests for x402-asc-conformance (offline, pure grading only).
import { strict as assert } from "node:assert";
import { gradeAscObject, parseAscObject, ascRubric, ascConformanceTool, ASC_LAYERS } from "../api/_lib/x402tools/x402-asc-conformance.mjs";
import { makeAllowlist, checksumSpec } from "../api/_lib/x402tools/x402-vendor-allowlist.mjs";

let passed = 0;
const t = (name, fn) => {
  fn();
  passed += 1;
};

// --- parseAscObject
t("parseAscObject: inline JSON string", () => {
  const o = parseAscObject('{"version":"pp.v1"}');
  assert.equal(o.version, "pp.v1");
});
t("parseAscObject: garbage -> null", () => {
  assert.equal(parseAscObject("not json {"), null);
});
t("parseAscObject: empty -> null", () => {
  assert.equal(parseAscObject(""), null);
});
t("parseAscObject: fetched JSON wins over inline", () => {
  const o = parseAscObject('{"version":"pp.v1"}', { version: "ds.v1" });
  assert.equal(o.version, "ds.v1");
});

// --- pp.v1
t("pp.v1: conforming object", () => {
  const g = gradeAscObject({
    version: "pp.v1",
    limits: { max_per_call_usdc: 0.01, max_hourly_usdc: 0.25, max_daily_usdc: 2 },
    domains: { allowed: [], blocked: [], strict_allowlist: false },
    rules: ["deny_non_https", "deny_amount_over_per_call_cap"],
  });
  assert.equal(g.verdict, "conforms");
  assert.equal(g.score.passed, g.score.total);
  assert.equal(g.layer, "pp.v1");
});
t("pp.v1: zero per-call cap -> missing + flag", () => {
  const g = gradeAscObject({ version: "pp.v1", limits: { max_per_call_usdc: 0 }, domains: { a: 1 }, rules: ["r"] });
  assert.ok(g.missing.includes("per_call_cap_positive"));
  assert.equal(g.flags.no_per_call_cap, true);
  assert.equal(g.verdict, "partial");
});
t("pp.v1: missing rules below threshold -> non_conformant", () => {
  const g = gradeAscObject({ version: "pp.v1", limits: {} });
  assert.equal(g.verdict, "non_conformant");
});

// --- ds.v1
t("ds.v1: conforming minimal", () => {
  const g = gradeAscObject({
    version: "ds.v1",
    principal: "orchestrator",
    daily_budget_usdc: 2,
    rules: ["deny_unknown_sub_agent"],
    sub_agents: [],
  });
  assert.equal(g.verdict, "conforms");
});
t("ds.v1: zero budget fails", () => {
  const g = gradeAscObject({ version: "ds.v1", daily_budget_usdc: 0, rules: ["r"], principal: "p" });
  assert.ok(g.missing.includes("has_daily_budget"));
});
t("ds.v1: sub agent without scope -> flag", () => {
  const g = gradeAscObject({ version: "ds.v1", daily_budget_usdc: 2, rules: ["r"], principal: "p", sub_agents: [{ cap: 1 }] });
  assert.equal(g.flags.empty_sub_agent_scopes, true);
  assert.equal(g.missing.includes("sub_agents_valid"), true);
});

// --- va.v1
const goodVa = () => makeAllowlist({
  owner: "agent-owner.example",
  vendors: [{ name: "Example Data", domain: "shop.billing.example.com", category: "data", max_atomic_per_call: 500 }],
  max_total_spend_atomic_per_day: 10000,
  human_approval_above_atomic: 500,
  expires_at: "2030-01-01T00:00:00Z",
});
t("va.v1: generator output conforms (checksum verified)", () => {
  const g = gradeAscObject(goodVa());
  assert.equal(g.verdict, "conforms");
  assert.equal(g.score.total, 9);
  assert.equal(g.missing.length, 0);
});
t("va.v1: tampered checksum -> checksum_mismatch, not conforms", () => {
  const spec = goodVa();
  spec.allow_domains.push("evil.example");
  const g = gradeAscObject(spec);
  assert.equal(g.flags.checksum_mismatch, true);
  assert.notEqual(g.verdict, "conforms");
});
t("va.v1: missing checksum -> checksum_present false", () => {
  const spec = goodVa();
  delete spec.checksum;
  const g = gradeAscObject(spec);
  assert.ok(g.missing.includes("checksum_present"));
  assert.ok(g.missing.includes("checksum_valid"));
});
t("va.v1: past expiry -> expired flag, partial (never conforms)", () => {
  const spec = makeAllowlist({
    owner: "o",
    vendors: [{ name: "v", domain: "shop.billing.example.com", category: "c", max_atomic_per_call: 1 }],
    max_total_spend_atomic_per_day: 100,
    human_approval_above_atomic: 50,
    expires_at: "2020-01-01T00:00:00Z",
  });
  const g = gradeAscObject(spec);
  assert.equal(g.flags.expired, true);
  assert.equal(g.missing.includes("not_expired"), true);
  assert.notEqual(g.verdict, "conforms");
});
t("va.v1: self_check failed -> self_check_failed flag", () => {
  const spec = goodVa();
  spec.self_check = { passed: false, probe: "off-list denied" };
  // re-sign so checksum matches the tampered self_check
  spec.checksum = checksumSpec({ ...spec, checksum: undefined });
  const g = gradeAscObject(spec);
  assert.equal(g.flags.self_check_failed, true);
  assert.notEqual(g.verdict, "conforms");
});

// --- da.v1
const goodDa = {
  version: "da.v1",
  current_level: 1,
  target_level: 3,
  steps: [
    { from_level: 1, to_level: 2, promote_when: "10 clean purchases", rollback_when: "any breach" },
    { from_level: 2, to_level: 3, promote_when: "30 clean purchases", rollback_when: "any over-cap call" },
  ],
};
t("da.v1: conforming ladder", () => {
  const g = gradeAscObject(goodDa);
  assert.equal(g.verdict, "conforms");
  assert.equal(g.score.total, 7);
});
t("da.v1: level 5 out of range", () => {
  const g = gradeAscObject({ ...goodDa, target_level: 5 });
  assert.equal(g.missing.includes("target_level_in_range"), true);
});
t("da.v1: current above target", () => {
  const g = gradeAscObject({ ...goodDa, current_level: 4, target_level: 2 });
  assert.equal(g.missing.includes("current_le_target"), true);
});
t("da.v1: step missing rollback_when -> flag", () => {
  const g = gradeAscObject({ ...goodDa, steps: [{ from_level: 1, to_level: 2, promote_when: "x" }] });
  assert.equal(g.flags.step_missing_rollback, true);
});

// --- version handling
t("unknown version -> unknown_version verdict", () => {
  const g = gradeAscObject({ version: "zz.v9" });
  assert.equal(g.verdict, "unknown_version");
  assert.equal(g.flags.unknown_version, true);
});
t("missing version -> missing_version verdict", () => {
  const g = gradeAscObject({ owner: "x" });
  assert.equal(g.verdict, "missing_version");
});
t("signal total derives from map size (never exceeds 100%)", () => {
  const g = gradeAscObject(goodVa());
  assert.ok(g.score.ratio <= 1);
  assert.ok(g.score.total >= 8);
});

// --- rubric + self-check
t("rubric covers all four layers", () => {
  const r = ascRubric();
  for (const l of ASC_LAYERS) assert.ok(Array.isArray(r.layers[l]) && r.layers[l].length >= 4, l);
  assert.ok(r.spec_url.includes("agent-spend-control"));
});

// --- module shape
t("tool shape: slug, price, description includes slug, <=500 chars", () => {
  const tool = ascConformanceTool;
  assert.equal(tool.slug, "x402-asc-conformance");
  assert.equal(tool.priceAtomic, 2000);
  assert.ok(tool.description.length <= 500, `desc len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-asc-conformance"));
});
t("tool shape: exampleQuery values are strings", () => {
  for (const [k, v] of Object.entries(ascConformanceTool.exampleQuery)) {
    assert.equal(typeof v, "string", `exampleQuery.${k} must be a string`);
  }
});
t("validate: BAD_MODE on unknown mode", () => {
  assert.equal(ascConformanceTool.validate({ mode: "nope" }).error, "BAD_MODE");
});
t("validate: OBJECT_OR_URL_REQUIRED when empty", () => {
  assert.equal(ascConformanceTool.validate({}).error, "OBJECT_OR_URL_REQUIRED");
});
t("validate: BAD_JSON_OBJECT on broken json", () => {
  assert.equal(ascConformanceTool.validate({ object: "{nope" }).error, "BAD_JSON_OBJECT");
});
t("validate: url accepted, inline accepted", () => {
  assert.equal(ascConformanceTool.validate({ url: "https://example.com/x.json" }).ok, true);
  assert.equal(ascConformanceTool.validate({ object: '{"version":"pp.v1"}' }).ok, true);
});

console.log(`asc-conformance: ${passed} passed, 0 failed`);
