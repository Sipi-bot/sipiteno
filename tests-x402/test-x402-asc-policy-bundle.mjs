// Tests for x402-asc-policy-bundle (offline, pure logic only).
import { strict as assert } from "node:assert";
import { makePolicyBundle, checkPolicyBundle, ascPolicyBundleTool, BUNDLE_VERSION } from "../api/_lib/x402tools/x402-asc-policy-bundle.mjs";
import { makeAllowlist, checksumSpec } from "../api/_lib/x402tools/x402-vendor-allowlist.mjs";

let passed = 0;
const t = (name, fn) => {
  fn();
  passed += 1;
};

const goodPp = {
  version: "pp.v1",
  owner: "agent-owner.example",
  limits: { max_per_call_usdc: 0.01, max_hourly_usdc: 0.25, max_daily_usdc: 2 },
  domains: { allowed: [], blocked: [], strict_allowlist: false },
  rules: ["deny_non_https", "deny_amount_over_per_call_cap"],
};
const goodDs = { version: "ds.v1", principal: "orchestrator", daily_budget_usdc: 2, rules: ["deny_unknown_sub_agent"], sub_agents: [] };
const goodVa = () => makeAllowlist({
  owner: "agent-owner.example",
  vendors: [{ name: "Example Data", domain: "shop.billing.example.com", category: "data", max_atomic_per_call: 500 }],
  max_total_spend_atomic_per_day: 10000,
  human_approval_above_atomic: 500,
  expires_at: "2030-01-01T00:00:00Z",
});
const goodDa = {
  version: "da.v1", current_level: 1, target_level: 2,
  steps: [{ from_level: 1, to_level: 2, promote_when: "10 clean purchases", rollback_when: "any breach" }],
};

// --- make
t("make: full four-layer bundle, checksum present", () => {
  const b = makePolicyBundle({ pp: goodPp, ds: goodDs, va: goodVa(), da: goodDa });
  assert.equal(b.version, BUNDLE_VERSION);
  assert.deepEqual(b.layers.sort(), ["da.v1", "ds.v1", "pp.v1", "va.v1"]);
  assert.match(b.bundle_checksum, /^[0-9a-f]{64}$/);
  assert.equal(b.self_check.passed, true);
});
t("make: accepts JSON strings as layers", () => {
  const b = makePolicyBundle({ pp: JSON.stringify(goodPp), ds: JSON.stringify(goodDs) });
  assert.equal(b.layers.length, 2);
});
t("make: single layer allowed", () => {
  const b = makePolicyBundle({ pp: goodPp });
  assert.deepEqual(b.layers, ["pp.v1"]);
});
t("make: no layers -> NO_LAYERS_FOUND", () => {
  assert.equal(makePolicyBundle({ pp: "not json" }).error, "NO_LAYERS_FOUND");
});
t("make: deterministic checksum (same input -> same checksum)", () => {
  const a = makePolicyBundle({ pp: goodPp, ds: goodDs });
  const b2 = makePolicyBundle({ pp: goodPp, ds: goodDs, generated_at: a.generated_at, principal: a.principal });
  assert.equal(a.bundle_checksum, b2.bundle_checksum);
});

// --- check
t("check: full bundle conforms", () => {
  const b = makePolicyBundle({ pp: goodPp, ds: goodDs, va: goodVa(), da: goodDa });
  const r = checkPolicyBundle(b);
  assert.equal(r.verdict, "conforms");
  assert.equal(r.layer_results.length, 4);
  assert.equal(r.missing.length, 0);
});
t("check: string input works", () => {
  const b = makePolicyBundle({ pp: goodPp });
  const r = checkPolicyBundle(JSON.stringify(b));
  assert.equal(r.verdict, "conforms");
});
t("check: tampered object -> checksum_mismatch verdict", () => {
  const b = makePolicyBundle({ pp: goodPp, ds: goodDs });
  b.objects.pp.limits.max_daily_usdc = 999;
  const r = checkPolicyBundle(b);
  assert.equal(r.verdict, "checksum_mismatch");
  assert.equal(r.flags.checksum_mismatch, true);
});
t("check: missing checksum -> not conforms", () => {
  const b = makePolicyBundle({ pp: goodPp });
  delete b.bundle_checksum;
  const r = checkPolicyBundle(b);
  assert.notEqual(r.verdict, "conforms");
});
t("check: unknown version -> invalid_bundle", () => {
  const b = makePolicyBundle({ pp: goodPp });
  b.version = "nope.v9";
  const r = checkPolicyBundle(b);
  assert.equal(r.verdict, "invalid_bundle");
});
t("check: garbage -> invalid_json", () => {
  assert.equal(checkPolicyBundle("nope").verdict, "invalid_json");
});
t("check: empty object -> invalid_bundle", () => {
  assert.equal(checkPolicyBundle({}).verdict, "invalid_bundle");
});
t("check: broken layer -> non_conformant + missing carries layer fix", () => {
  const brokenDs = { version: "ds.v1", principal: "", daily_budget_usdc: 0, rules: [] };
  const b = makePolicyBundle({ pp: goodPp, ds: brokenDs });
  const r = checkPolicyBundle(b);
  assert.equal(r.verdict, "non_conformant");
  assert.ok(r.missing.some((m) => m.startsWith("ds:")));
});
t("check: partial layer -> partial verdict", () => {
  const weakVa = makeAllowlist({
    owner: "o",
    vendors: [{ name: "v", domain: "shop.billing.example.com", category: "c", max_atomic_per_call: 1 }],
    max_total_spend_atomic_per_day: 100,
    human_approval_above_atomic: 50,
    expires_at: "2020-01-01T00:00:00Z",
  });
  const b = makePolicyBundle({ pp: goodPp, va: weakVa });
  const r = checkPolicyBundle(b);
  assert.equal(r.verdict, "partial");
});
t("check: failed self_check -> not conforms even when re-signed", () => {
  const b = makePolicyBundle({ pp: goodPp });
  b.self_check = { passed: false };
  b.bundle_checksum = checksumSpec({ ...b, bundle_checksum: undefined });
  const r = checkPolicyBundle(b);
  assert.equal(r.flags.self_check_passed, false);
  assert.notEqual(r.verdict, "conforms");
});

// --- validate
t("validate: BAD_MODE", () => {
  assert.equal(ascPolicyBundleTool.validate({ mode: "x" }).error, "BAD_MODE");
});
t("validate: check without bundle -> BUNDLE_REQUIRED", () => {
  assert.equal(ascPolicyBundleTool.validate({ mode: "check" }).error, "BUNDLE_REQUIRED");
});
t("validate: check bad json -> BAD_JSON_BUNDLE", () => {
  assert.equal(ascPolicyBundleTool.validate({ mode: "check", bundle: "{no" }).error, "BAD_JSON_BUNDLE");
});
t("validate: make with no layers -> AT_LEAST_ONE_LAYER_REQUIRED", () => {
  assert.equal(ascPolicyBundleTool.validate({}).error, "AT_LEAST_ONE_LAYER_REQUIRED");
});
t("validate: make bad layer json -> BAD_JSON_PP", () => {
  assert.equal(ascPolicyBundleTool.validate({ pp: "{no" }).error, "BAD_JSON_PP");
});
t("validate: make ok", () => {
  assert.equal(ascPolicyBundleTool.validate({ pp: JSON.stringify(goodPp) }).ok, true);
});

// --- module shape
t("tool shape: slug, price, description <=500 incl slug", () => {
  const tool = ascPolicyBundleTool;
  assert.equal(tool.slug, "x402-asc-policy-bundle");
  assert.equal(tool.priceAtomic, 2000);
  assert.ok(tool.description.length <= 500, `len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-asc-policy-bundle"));
});
t("tool shape: exampleQuery values are strings", () => {
  for (const [k, v] of Object.entries(ascPolicyBundleTool.exampleQuery)) {
    assert.equal(typeof v, "string", `${k} must be string`);
  }
});

console.log(`asc-policy-bundle: ${passed} passed, 0 failed`);
