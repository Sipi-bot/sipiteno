// tests-x402/test-x402-spec-drift.mjs — offline checks for x402-spec-drift
import { specDrift, specDriftTool } from "../api/_lib/x402tools/x402-spec-drift.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const NOW = Date.parse("2026-12-23T08:00:00.000Z");
const H = (o) => new Headers(o);

function wall(status, body, headers = {}) {
  return { status, headers: H(headers), body: body || "", bytes: (body || "").length, json: (() => { try { return body ? JSON.parse(body) : null; } catch { return null; } })() };
}

const CHALLENGE = {
  x402Version: 1,
  error: "X-402 payment required",
  accepts: [{
    scheme: "exact", network: "base", maxAmountRequired: "50000",
    resource: "https://seller.example/api/paid", description: "paid tool call",
    mimeType: "application/json", payTo: "0x" + "a".repeat(40),
    asset: "0x" + "b".repeat(40), extra: { name: "USD Coin", version: "2" },
  }],
};

// tool shape
ok("slug", specDriftTool.slug === "x402-spec-drift");
ok("path", specDriftTool.path === "/api/x402/x402-spec-drift");
ok("priceAtomic 0.05", specDriftTool.priceAtomic === 50000);
ok("priceLabel", specDriftTool.priceLabel === "0.05");
ok("description <= 500", specDriftTool.description.length <= 500);
ok("description has slug + price", specDriftTool.description.includes("x402-spec-drift") && specDriftTool.description.includes("$0.05"));
ok("method GET", (specDriftTool.method || "GET") === "GET");
ok("no formal-verification claim", !specDriftTool.description.toLowerCase().includes("formal verification"));
ok("exampleQuery present", !!specDriftTool.exampleQuery.endpoint);

// validate
ok("missing endpoint", specDriftTool.validate({}).ok === false);
ok("non-https endpoint", specDriftTool.validate({ endpoint: "http://seller.example/api" }).ok === false);
ok("valid endpoint", specDriftTool.validate({ endpoint: "https://seller.example/api/paid" }).ok === true);
ok("url alias", specDriftTool.validate({ url: "https://seller.example/api/paid" }).ok === true);
ok("exampleQuery live wall", specDriftTool.exampleQuery.endpoint === "https://sipiteno.com/api/x402/vat-check");

// composition: fully conformant wall + listed manifest -> conformant, december items unverifiable
const goodWall = wall(402, JSON.stringify(CHALLENGE), { "www-authenticate": "tempo realm=x402" });
const manifestDoc = { resources: [{ url: "https://seller.example/api/paid", description: "paid tool" }] };
const ev1 = { wall: goodWall, manifest: wall(200, JSON.stringify(manifestDoc), { "content-type": "application/json" }) };
const v1 = specDrift({ endpoint: "https://seller.example/api/paid" }, ev1, new Date(NOW));
ok("conformant verdict", v1.verdict === "conformant");
ok("5 machine checks", v1.machine_checks.length === 5 && v1.counts.pass === 5 && v1.counts.fail === 0);
ok("confidence high", v1.confidence === "high");
ok("december wave 4 items", v1.december_wave.length === 4);
ok("december items unverifiable, not guessed", v1.december_wave.every((d) => d.status === "unverifiable") && v1.december_wave.every((d) => d.action && d.changed));
ok("bottom line honest", v1.bottom_line.includes("not formal verification") && v1.bottom_line.includes("settlement-time"));

// composition: 200 endpoint with no wall -> non_conformant
const ev2 = { wall: wall(200, '{"ok":true}'), manifest: wall(404, "") };
const v2 = specDrift({ endpoint: "https://seller.example/api/paid" }, ev2, new Date(NOW));
ok("no-wall verdict", v2.verdict === "non_conformant");
ok("wall_402 fails on 200", v2.machine_checks[0].status === "fail");
ok("challenge body unverifiable on 200", v2.machine_checks[1].status === "unverifiable");
ok("confidence high with 200 evidence", v2.confidence === "high");

// composition: malformed accept (bad payTo) -> fail on accept_shape
const badAccept = JSON.parse(JSON.stringify(CHALLENGE));
badAccept.accepts[0].payTo = "0x1234";
const ev3 = { wall: wall(402, JSON.stringify(badAccept), { "www-authenticate": "tempo" }), manifest: wall(404, "") };
const v3 = specDrift({ endpoint: "https://seller.example/api/paid" }, ev3, new Date(NOW));
ok("bad payTo -> non_conformant", v3.verdict === "non_conformant");
ok("accept_shape fails and names payTo", v3.machine_checks[2].status === "fail" && v3.machine_checks[2].note.includes("payTo"));

// composition: 402 without challenge header + no manifest -> drift_risk
const ev4 = { wall: wall(402, JSON.stringify(CHALLENGE)), manifest: wall(404, "") };
const v4 = specDrift({ endpoint: "https://seller.example/api/paid" }, ev4, new Date(NOW));
ok("drift_risk verdict", v4.verdict === "drift_risk");
ok("manifest warn names discovery gap", v4.machine_checks[4].status === "warn" && v4.machine_checks[4].note.includes("manifest"));

// composition: everything unreachable -> unverifiable, low confidence, no guessing
const ev5 = { wall: wall(0, ""), manifest: wall(0, "") };
const v5 = specDrift({ endpoint: "https://seller.example/api/paid" }, ev5, new Date(NOW));
ok("unreachable -> unverifiable verdict", v5.verdict === "unverifiable");
ok("low confidence when nothing fetched", v5.confidence === "low");
ok("no fabricated conclusions", v5.bottom_line.includes("nothing is claimed"));

// manifest oversize warning (64KB cap)
const fatManifest = { resources: Array.from({ length: 4000 }, (_, i) => ({ url: "https://x" + i + ".example/api", description: "x".repeat(20) })) };
const ev6 = { wall: goodWall, manifest: wall(200, JSON.stringify(fatManifest), { "content-type": "application/json" }) };
ev6.manifest.bytes = JSON.stringify(fatManifest).length;
const v6 = specDrift({ endpoint: "https://seller.example/api/paid" }, ev6, new Date(NOW));
ok("oversize manifest warned", v6.machine_checks[4].status === "warn" && v6.machine_checks[4].note.includes("64KB"));

// composition: v2 (tempo-style) wall - amount + top-level resource.url, no per-accept resource
const V2 = {
  x402Version: 2, error: "Payment required",
  resource: { url: "https://seller.example/api/paid", mimeType: "application/json" },
  accepts: [{ scheme: "exact", network: "eip155:8453", amount: "50000", payTo: "0x" + "a".repeat(40), asset: "0x" + "b".repeat(40), extra: { name: "USD Coin", version: "2" } }],
};
const evV2 = { wall: wall(402, JSON.stringify(V2), { "www-authenticate": "tempo" }), manifest: wall(200, JSON.stringify(manifestDoc), { "content-type": "application/json" }) };
const vV2 = specDrift({ endpoint: "https://seller.example/api/paid" }, evV2, new Date(NOW));
ok("v2 wall conformant (amount + top-level resource.url)", vV2.verdict === "conformant");
ok("v2 resource_match reads resource.url", vV2.machine_checks[3].status === "pass");
ok("v2 accept_shape reads amount/asset", vV2.machine_checks[2].status === "pass" && vV2.machine_checks[2].note.includes("v2 shape"));
// v2 wall with broken amount -> fail
const V2bad = JSON.parse(JSON.stringify(V2));
V2bad.accepts[0].amount = "abc";
const vV2bad = specDrift({ endpoint: "https://seller.example/api/paid" }, { wall: wall(402, JSON.stringify(V2bad), { "www-authenticate": "tempo" }), manifest: wall(404, "") }, new Date(NOW));
ok("v2 bad amount fails accept_shape", vV2bad.machine_checks[2].status === "fail" && vV2bad.machine_checks[2].note.includes("amount"));

console.log(`\nx402-spec-drift: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
