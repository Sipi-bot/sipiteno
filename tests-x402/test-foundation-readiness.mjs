import assert from "node:assert/strict";
import { foundationReadinessTool as t } from "../api/_lib/x402tools/x402-foundation-readiness.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-foundation-readiness", "slug");
ok(t.path === "/api/x402/x402-foundation-readiness", "path");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-foundation-readiness"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "localhost" }).ok, "dotless rejected");
ok(t.validate({ url: "acme.com" }).value.url === "https://acme.com", "bare domain normalized");
ok(t.validate({ url: "https://a.com/x" }).value.url === "https://a.com", "origin only");

const v2 = JSON.stringify({
  x402: "2", accepts: [{ scheme: "exact", network: "eip155:8453", version: "2", payTo: "0x" + "a".repeat(40), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }],
  resources: [{ url: "https://a.com/api/x" }], mcp: "https://a.com/mcp", openapi: "https://a.com/openapi.json",
});
const fetchOk = () => async () => new Response(v2, { status: 200 });
let r = await t.run({ url: "https://good.com" }, { fetch: fetchOk() });
ok(r.ok, "run ok");
ok(r.result.score === 100 && r.result.grade === "A", "v2 perfect -> 100/A, got " + r.result.score);
ok(r.result.fixes.length === 0, "no fixes");

const v1 = JSON.stringify({
  accepts: [{ scheme: "exact", version: "1", payTo: "notanaddress", asset: "0x" + "b".repeat(40) }, { scheme: "other", version: "1", payTo: "0x" + "c".repeat(40), asset: "0x" + "d".repeat(40) }],
});
const r2 = await t.run({ url: "https://old.com" }, { fetch: async () => new Response(v1, { status: 200 }) });
const keys = Object.fromEntries(r2.result.checks.map(c => [c.key, c.present]));
ok(keys.spec_version_2 === false, "v1 fails version check");
ok(keys.valid_payto === false, "bad payTo fails");
ok(keys.single_scheme_accepts === false, "mixed schemes fail");
ok(keys.resources_listed === false && keys.mcp_declared === false && keys.openapi_linked === false, "missing extras flagged");
ok(r2.result.score === 30, "score 30 on this manifest, got " + r2.result.score);

// offline manifest
const r3 = await t.run({ url: "https://off.com" }, { fetch: async () => new Response("nope", { status: 404 }) });
ok(r3.result.score === 0 && r3.result.grade === "F", "offline -> 0/F");

// non-JSON but recognizable
const r4 = await t.run({ url: "https://txt.com" }, { fetch: async () => new Response("endpoints listed here", { status: 200 }) });
ok(r4.result.checks.find(c => c.key === "manifest_json").present === true, "non-JSON recognizable manifest passes presence");

ok(t.exampleQuery.url === "sipiteno.com", "exampleQuery");
ok(t.outputExample.checks.length === 7, "outputExample shape");

console.log("ALL-15-PASS");
