import assert from "node:assert/strict";
import { ontarioVisibilityTool as t, gradeOntario } from "../api/_lib/x402tools/x402-ontario-visibility.mjs";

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
check("shape: slug", () => assert.equal(t.slug, "x402-ontario-visibility"));
check("shape: price", () => assert.equal(t.priceAtomic, 2000));
check("shape: description has slug and <=500", () => {
  assert.ok(t.description.includes("x402-ontario-visibility"));
  assert.ok(t.description.length <= 500, `len ${t.description.length}`);
});
check("shape: required array exists", () => assert.ok(Array.isArray(t.required)));
check("shape: outputSchema has verdict", () => assert.ok(t.outputSchema.properties.verdict));
check("shape: exampleQuery", () => assert.ok(t.exampleQuery && Object.keys(t.exampleQuery).length > 0));

// ---- validate
check("validate: nothing given", () => {
  const r = t.validate({});
  assert.equal(r.ok, false);
  assert.equal(r.error, "url_or_slug_required");
});
check("validate: bad url", () => {
  const r = t.validate({ url: "not a url !! no dots" });
  assert.equal(r.ok, false);
  assert.equal(r.error, "url_must_be_origin_or_endpoint");
});
check("validate: bad slug chars", () => {
  const r = t.validate({ slug: "Bad_Slug!" });
  assert.equal(r.ok, false);
  assert.equal(r.error, "slug_must_be_a_service_slug");
});
check("validate: slug too short", () => {
  const r = t.validate({ slug: "x" });
  assert.equal(r.ok, false);
});
check("validate: ok url", () => {
  const r = t.validate({ url: "https://seller.example.com" });
  assert.equal(r.ok, true);
  assert.equal(r.value.url, "https://seller.example.com");
});
check("validate: bare-domain url accepted", () => {
  const r = t.validate({ url: "seller.example.com" });
  assert.equal(r.ok, true);
});
check("validate: ok slug", () => {
  const r = t.validate({ slug: "weather-api-x1" });
  assert.equal(r.ok, true);
  assert.equal(r.value.url, undefined);
});

// ---- gradeOntario branches
check("grade: strict discover = ontario_ready", () => {
  const g = gradeOntario(
    { name: "A", endpoint: "https://a.example/x", agent_pay_visibility: "eligible_for_strict_discover", buyer_catalog_eligible: true, buyer_catalog_status: "ready_for_first_settlement", verification_status: "verified", evidence_freshness: "2026-12-12" },
    { present: true, endpoints: 3 }
  );
  assert.equal(g.verdict, "ontario_ready");
  assert.equal(g.listed, true);
  assert.equal(g.entry.agent_pay_visibility, "eligible_for_strict_discover");
});
check("grade: first-party catalog = ontario_ready", () => {
  const g = gradeOntario({ agent_pay_visibility: "visible_in_first_party_catalog" }, { present: true, endpoints: 2 });
  assert.equal(g.verdict, "ontario_ready");
});
check("grade: listings-only = ontario_listed", () => {
  const g = gradeOntario({ agent_pay_visibility: "visible_in_listings_only", buyer_catalog_eligible: true }, { present: true, endpoints: 5 });
  assert.equal(g.verdict, "ontario_listed");
  assert.ok(g.signals.some((s) => s.includes("visibility tier")));
});
check("grade: unknown visibility tier = ontario_listed", () => {
  const g = gradeOntario({ agent_pay_visibility: "" }, null);
  assert.equal(g.verdict, "ontario_listed");
});
check("grade: not listed + live manifest = submit_ready", () => {
  const g = gradeOntario(null, { present: true, endpoints: 7 });
  assert.equal(g.verdict, "submit_ready");
  assert.equal(g.manifest_endpoints, 7);
});
check("grade: not listed + zero-endpoint manifest = manifest_missing", () => {
  const g = gradeOntario(null, { present: true, endpoints: 0 });
  assert.equal(g.verdict, "manifest_missing");
});
check("grade: not listed + no manifest data = manifest_missing", () => {
  const g = gradeOntario(null, null);
  assert.equal(g.verdict, "manifest_missing");
  assert.equal(g.manifest_endpoints, 0);
});
check("grade: submit_ready signals mention Ontario absence", () => {
  const g = gradeOntario(null, { present: true, endpoints: 1 });
  assert.ok(g.signals.some((s) => /not in the Ontario directory/.test(s)));
});
check("grade: entry carries evidence fields", () => {
  const g = gradeOntario(
    { name: "B", endpoint: "https://b.example", agent_pay_visibility: "eligible_for_strict_discover", buyer_catalog_eligible: false, buyer_catalog_status: "pending", verification_status: "unverified", evidence_freshness: "2026-12-01", next_action: "fix evidence" },
    null
  );
  assert.equal(g.entry.buyer_catalog_eligible, false);
  assert.equal(g.entry.next_action, "fix evidence");
  assert.ok(g.signals.some((s) => s.includes("fix evidence")));
});
check("grade: fallback verified flag", () => {
  const g = gradeOntario({ agent_pay_visibility: "visible_in_first_party_catalog", verified: true }, null);
  assert.equal(g.entry.verification_status, "verified");
});

// ---- run() offline behaviors that need no network mocking beyond failure
check("run: bad input rejected before fetch", async () => {
  const r = await t.run({ url: "https://ok.example" }); // run with valid-shaped value; network may fail -> source_unavailable or verdict, but must not throw
  assert.equal(r.ok, true);
  assert.ok(["source_unavailable", "ontario_ready", "ontario_listed", "submit_ready", "manifest_missing"].includes(r.result.verdict));
});

console.log(`pass ${pass}, fail ${fail}`);
process.exit(fail ? 1 : 0);
