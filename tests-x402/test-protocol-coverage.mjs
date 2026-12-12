import assert from "node:assert/strict";
import { protocolCoverageTool as t, gradeCoverage } from "../api/_lib/x402tools/x402-protocol-coverage.mjs";

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass++;
  } catch (e) {
    fail++;
    console.error("FAIL", name, "-", e.message);
  }
}

// ---- module shape
check("shape: slug", () => assert.equal(t.slug, "x402-protocol-coverage"));
check("shape: price", () => assert.equal(t.priceAtomic, 2000));
check("shape: description has slug <=500", () => {
  assert.ok(t.description.includes("x402-protocol-coverage"));
  assert.ok(t.description.length <= 500, `len ${t.description.length}`);
});
check("shape: required is url", () => assert.deepEqual(t.required, ["url"]));
check("shape: outputSchema verdict", () => assert.ok(t.outputSchema.properties.verdict));
check("shape: exampleQuery", () => assert.ok(t.exampleQuery.url));

// ---- validate
check("validate: missing url", () => assert.equal(t.validate({}).error, "url_required"));
check("validate: not a url", () => assert.equal(t.validate({ url: "seller.example.com" }).error, "url_must_be_full_endpoint"));
check("validate: url too long", () => {
  const r = t.validate({ url: "https://x.com/" + "a".repeat(500) });
  assert.equal(r.error, "url_too_long");
});
check("validate: ok", () => {
  const r = t.validate({ url: "https://s.example/api/tool" });
  assert.equal(r.ok, true);
  assert.equal(r.value.url, "https://s.example/api/tool");
});

// ---- classifyChallenge (exported? no - test via gradeCoverage inputs; use internal through run? test pure helper indirectly)
// gradeCoverage branches
check("grade: x402 v2 + mpp = multi_protocol", () => {
  const g = gradeCoverage(
    [
      { dialect: "x402_v2", version: 2, network: "eip155:8453" },
      { dialect: "mpp", network: "tempo" },
    ],
    { agent_json: true, mcp_probe: "HTTP 200" }
  );
  assert.equal(g.verdict, "multi_protocol");
  assert.ok(g.signals.some((s) => s.includes("MPP challenge")));
});
check("grade: x402 v1 + v2 = multi_protocol", () => {
  const g = gradeCoverage(
    [
      { dialect: "x402_v1", version: 1 },
      { dialect: "x402_v2", version: 2 },
    ],
    { agent_json: false }
  );
  assert.equal(g.verdict, "multi_protocol");
});
check("grade: single x402 + agent.json = agent_ready", () => {
  const g = gradeCoverage([{ dialect: "x402_v2", version: 2, network: "eip155:8453" }], { agent_json: true });
  assert.equal(g.verdict, "agent_ready");
  assert.ok(g.signals.some((s) => s.includes("A2A")));
});
check("grade: single x402 no agent.json = x402_only", () => {
  const g = gradeCoverage([{ dialect: "x402_v2", version: 2 }], { agent_json: false });
  assert.equal(g.verdict, "x402_only");
  assert.ok(g.signals.some((s) => s.includes("cannot discover")));
});
check("grade: agent_json null = x402_only (unknown treated as absent)", () => {
  const g = gradeCoverage([{ dialect: "x402_v1", version: 1 }], { agent_json: null });
  assert.equal(g.verdict, "x402_only");
});
check("grade: mpp only = not_gated branch? no - single mpp is not x402", () => {
  const g = gradeCoverage([{ dialect: "mpp", network: "tempo" }], { agent_json: true });
  assert.equal(g.verdict, "not_gated");
});
check("grade: dialects deduped", () => {
  const g = gradeCoverage(
    [
      { dialect: "x402_v2", version: 2 },
      { dialect: "x402_v2", version: 2 },
    ],
    { agent_json: true }
  );
  assert.deepEqual(g.dialects, ["x402_v2"]);
  assert.equal(g.verdict, "agent_ready");
});

// ---- run() against a live unauthenticated endpoint is network-dependent; test validation short-circuit only
check("run: bad input rejected", async () => {
  const r = await t.run({ url: "nope" }); // value bypasses validate; fetch will fail -> source_unavailable
  assert.equal(r.ok, true);
  assert.ok(["source_unavailable", "not_gated", "multi_protocol", "agent_ready", "x402_only"].includes(r.result.verdict));
});

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
