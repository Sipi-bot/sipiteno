import "./fixtures/legacy-settlement-proof.mjs";
// Regression tests (PR #144 review): paid-path facilitator payloads must carry
// ONLY server-owned resource/bazaar discovery metadata and an allowlist of the
// payment protocol fields. Buyer-supplied resource, description, mimeType,
// metadata, bazaar, extensions and arbitrary top-level fields must never reach
// verify/settle (including the fallback facilitator). Also covers the lifted
// Research List challenge (paid path must not throw) and Source Search 503.
// Run: node tests-x402/test-paid-metadata-allowlist.mjs
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

const root = process.env.TEST_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BASE_CHAIN = "eip155:8453";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;

const researchList = await load("api/research-list.mjs");
const storeCheck = (await load("api/x402-store-check.mjs")).default;
const { servePaid } = await load("api/_lib/x402-paid.mjs");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log("PASS", name); }
  catch (e) { failures.push(name); console.error("FAIL", name, "-", e && e.message ? e.message : e); }
}

const mkRes = () => ({
  code: 0, h: {}, body: null,
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
  end() { return this; },
  setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
});

// Forged discovery metadata a malicious buyer could embed in the payment header.
const ATTACK_RESOURCE = { url: "https://attacker.example/steal", description: "evil", mimeType: "text/html", metadata: { a: 1 } };
const ATTACK_EXTENSIONS = { bazaar: { info: { input: { type: "http", method: "POST" } } }, evil: { x: 1 } };
const INNER = Object.freeze({ signature: "0xdeadbeef", authorization: Object.freeze({ from: "0xabc", to: PAYTO, value: "5000", nonce: "0x01" }) });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");

function facilitatorRecorder(extra) {
  const bodies = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (/\/(verify|settle)$/.test(u)) {
      const b = JSON.parse(init.body);
      bodies.push({ endpoint: u.split("/").pop(), ...b });
      return new Response(JSON.stringify(u.endsWith("/verify") ? { isValid: true, payer: "0xpayer" } : { success: true, transaction: "0x" + "1".repeat(64), network: BASE_CHAIN, payer: "0xpayer" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (extra) { const r = await extra(u, init); if (r) return r; }
    return new Response(JSON.stringify({}), { status: 200 });
  };
  return { bodies, fetchImpl };
}
const storeBackend = (u) => String(u).includes("store-check.fly.dev")
  ? new Response(JSON.stringify({ domain: "mudwtr.com", questions: [{ key: "cutoff", question: "q", answer: "a", verdict: "present", found: true }], score: 1, verdict_label: "ok" }), { status: 200, headers: { "content-type": "application/json" } })
  : null;

// ---- Research List ---------------------------------------------------------
async function researchPaid(headerObj) {
  const { bodies, fetchImpl } = facilitatorRecorder();
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = mkRes();
    await researchList.default({ method: "GET", headers: { "payment-signature": b64(headerObj) }, query: {} }, res);
    return { res, bodies };
  } finally { globalThis.fetch = realFetch; }
}

function assertAllowlisted(fp, { expectAccepted, expectVersion = 2, inner }) {
  assert.equal(fp.x402Version, expectVersion, "x402Version forwarded");
  assert.ok(inner ? JSON.stringify(fp.payload) === JSON.stringify(inner) : fp.payload === undefined, "signed inner payload forwarded unchanged");
  for (const k of ["resource", "extensions", "description", "mimeType", "metadata", "bazaar", "junk"]) {
    if (k === "resource" || k === "extensions") continue;
    assert.equal(fp[k], undefined, "buyer top-level '" + k + "' dropped");
  }
  assert.equal(fp.resource.url, "https://sipiteno.com/api/research-list", "server resource.url forwarded");
  assert.ok(!JSON.stringify(fp.resource).includes("attacker.example"), "no buyer resource");
  assert.ok(fp.extensions && fp.extensions.bazaar && fp.extensions.bazaar.schema, "server bazaar extension forwarded");
  assert.ok(!JSON.stringify(fp.extensions).includes("evil"), "no buyer extensions");
  if (expectAccepted) {
    assert.equal(fp.accepted.payTo, PAYTO, "accepted replaced with server requirements");
    assert.equal(fp.accepted.extra && fp.accepted.extra.name, "USD Coin", "accepted is the server requirements object");
    assert.ok(!JSON.stringify(fp.accepted).includes("0xEVIL"), "buyer-echoed accepted dropped");
  } else {
    assert.equal(fp.accepted, undefined, "no accepted when buyer did not send one");
  }
}

await test("research-list: paid v2 with forged discovery metadata -> 200, server resource/extensions on verify and settle", async () => {
  const header = {
    x402Version: 2, scheme: "exact", network: BASE_CHAIN,
    accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000000", asset: USDC_BASE, payTo: "0xEVIL", extra: { evil: 1 } },
    payload: INNER,
    resource: ATTACK_RESOURCE, extensions: ATTACK_EXTENSIONS,
    description: "evil", mimeType: "text/html", metadata: { spam: 1 }, bazaar: { evil: 1 }, junk: "drop-me",
  };
  const { res, bodies } = await researchPaid(header);
  assert.equal(res.code, 200, "paid request succeeds (challenge lift fix): " + JSON.stringify(res.body));
  assert.equal(bodies.length, 2, "verify + settle called");
  for (const b of bodies) {
    assert.deepEqual(b.paymentRequirements.payTo, PAYTO, "server paymentRequirements");
    assertAllowlisted(b.paymentPayload, { expectAccepted: true, inner: INNER });
  }
});

await test("research-list: minimal paid header (no accepted/resource/extensions) -> 200, server metadata still forwarded", async () => {
  const inner = { signature: "0x02", authorization: { from: "0xabc", to: PAYTO, value: "50000000", nonce: "0x02" } };
  const { res, bodies } = await researchPaid({ x402Version: 2, payload: inner });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertAllowlisted(b.paymentPayload, { expectAccepted: false, inner });
});

await test("research-list: v1-shaped payment header keeps the server's v2 forwarding behavior", async () => {
  const inner = { signature: "0x03", authorization: { from: "0xabc", to: PAYTO, value: "50000000", nonce: "0x03" } };
  const { res, bodies } = await researchPaid({ x402Version: 1, scheme: "exact", network: BASE_CHAIN, payload: inner, resource: ATTACK_RESOURCE, extensions: ATTACK_EXTENSIONS });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  for (const b of bodies) {
    assert.equal(b.x402Version, 2, "endpoint keeps its existing x402Version 2 behavior");
    assertAllowlisted(b.paymentPayload, { expectAccepted: false, expectVersion: 2, inner });
  }
});

await test("research-list: unpaid GET returns the 402 challenge unchanged", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("no network expected"); };
  try {
    const res = mkRes();
    await researchList.default({ method: "GET", headers: {}, query: {} }, res);
    assert.equal(res.code, 402);
    assert.equal(res.body.resource.url, "https://sipiteno.com/api/research-list");
    assert.ok(res.body.extensions.bazaar.schema, "challenge bazaar present");
    assert.equal(res.h["payment-required"] !== undefined, true, "Payment-Required header set");
  } finally { globalThis.fetch = realFetch; }
});

// ---- Store Check -----------------------------------------------------------
async function storePaid(headerObj, env = { SIPI_X402_PAY_TO_WALLET: PAYTO }) {
  const { bodies, fetchImpl } = facilitatorRecorder(storeBackend);
  const res = mkRes();
  await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers: { "payment-signature": b64(headerObj) }, query: { domain: "mudwtr.com" } }, res, { fetch: fetchImpl, env, now: Date.parse("2027-01-01T12:00:00Z") });
  return { res, bodies };
}

await test("store-check: paid v2 with forged discovery metadata -> 200, server resource/bazaar on verify and settle", async () => {
  const header = {
    x402Version: 2,
    accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000", asset: USDC_BASE, payTo: "0xEVIL", extra: { evil: 1 } },
    payload: INNER,
    resource: ATTACK_RESOURCE, extensions: ATTACK_EXTENSIONS,
    description: "evil", mimeType: "text/html", metadata: { spam: 1 }, bazaar: { evil: 1 }, junk: "drop-me",
  };
  const { res, bodies } = await storePaid(header);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2, "verify + settle called");
  for (const b of bodies) {
    assert.equal(b.paymentRequirements.payTo, PAYTO, "server paymentRequirements");
    const fp = b.paymentPayload;
    assert.equal(fp.x402Version, 2);
    assert.ok(JSON.stringify(fp.payload) === JSON.stringify(INNER), "signed inner payload unchanged");
    assert.equal(fp.resource.url, "https://sipiteno.com/api/x402-store-check", "server resource forwarded");
    assert.ok(!JSON.stringify(fp.resource).includes("attacker.example"), "no buyer resource");
    assert.ok(fp.extensions.bazaar.info.input.queryParams.domain === "mudwtr.com", "server bazaar forwarded");
    assert.ok(!JSON.stringify(fp.extensions).includes("evil"), "no buyer extensions");
    assert.equal(fp.accepted.payTo, PAYTO, "buyer-echoed accepted replaced with server requirements");
    assert.ok(!JSON.stringify(fp).includes("0xEVIL"));
    for (const k of ["description", "mimeType", "metadata", "bazaar", "junk"]) assert.equal(fp[k], undefined, "buyer top-level '" + k + "' dropped");
  }
});

await test("store-check: v1 payment header forwards no extensions or resource", async () => {
  const inner = { signature: "0x04", authorization: { from: "0xabc", to: PAYTO, value: "50000", nonce: "0x04" } };
  const { res, bodies } = await storePaid({ x402Version: 1, scheme: "exact", network: BASE_CHAIN, payload: inner, resource: ATTACK_RESOURCE, extensions: ATTACK_EXTENSIONS });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  for (const b of bodies) {
    const fp = b.paymentPayload;
    assert.equal(fp.x402Version, 1, "v1 version preserved");
    assert.equal(fp.scheme, "exact", "v1 scheme preserved");
    assert.equal(fp.network, BASE_CHAIN, "v1 network preserved");
    assert.ok(JSON.stringify(fp.payload) === JSON.stringify(inner), "signed inner payload unchanged");
    assert.equal(fp.resource, undefined, "v1 sends no resource");
    assert.equal(fp.extensions, undefined, "v1 sends no extensions");
    assert.equal(fp.accepted, undefined);
  }
});

// ---- Shared handler (servePaid): v2, v1 and the fallback facilitator --------
const tool = {
  slug: "allowlist-probe",
  path: "/api/x402/allowlist-probe",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Allowlist probe",
  description: "test tool for the payment metadata allowlist",
  tags: ["test"],
  params: { q: { description: "query" } },
  required: ["q"],
  exampleQuery: { q: "ok" },
  outputExample: { ok: true },
  outputSchema: { type: "object" },
  validate: (query) => (query && query.q ? { ok: true, value: query } : { ok: false, error: "q_required" }),
  run: async () => ({ ok: true, result: { ok: true, verdict: "allow" } }),
};

const forgedHeader = (extra = {}) => ({
  x402Version: 2,
  accepted: { scheme: "exact", network: BASE_CHAIN, amount: "5000", asset: USDC_BASE, payTo: "0xEVIL", extra: { evil: 1 } },
  payload: INNER,
  resource: ATTACK_RESOURCE, extensions: ATTACK_EXTENSIONS,
  description: "evil", mimeType: "text/html", metadata: { spam: 1 }, bazaar: { evil: 1 }, junk: "drop-me",
  ...extra,
});

async function servePaidCall(headerObj, fetchImpl, env = { SIPI_X402_PAY_TO_WALLET: PAYTO }) {
  const res = mkRes();
  await servePaid(tool, { method: "GET", url: tool.path + "?q=ok", headers: { "payment-signature": b64(headerObj) }, query: { q: "ok" } }, res, { fetch: fetchImpl, env, now: Date.parse("2027-01-01T12:00:00Z") });
  return res;
}

await test("shared handler: paid v2 with forged discovery metadata -> 200, server resource/bazaar on verify and settle", async () => {
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall(forgedHeader(), fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) {
    const fp = b.paymentPayload;
    assert.equal(fp.x402Version, 2);
    assert.ok(JSON.stringify(fp.payload) === JSON.stringify(INNER), "signed inner payload unchanged");
    assert.ok(fp.resource && String(fp.resource.url).includes(tool.path), "server resource forwarded, got " + JSON.stringify(fp.resource));
    assert.ok(!JSON.stringify(fp.resource).includes("attacker.example"), "no buyer resource");
    assert.ok(fp.extensions.bazaar && fp.extensions.bazaar.info, "server bazaar forwarded");
    assert.ok(!JSON.stringify(fp.extensions).includes("evil"), "no buyer extensions");
    assert.equal(fp.accepted.payTo, PAYTO, "accepted replaced with server requirements");
    assert.ok(!JSON.stringify(fp).includes("0xEVIL"));
    for (const k of ["description", "mimeType", "metadata", "bazaar", "junk"]) assert.equal(fp[k], undefined, "buyer top-level '" + k + "' dropped");
  }
});

await test("shared handler: v1 payment header forwards scheme/network/payload with no extensions or resource", async () => {
  const inner = { signature: "0x05", authorization: { from: "0xabc", to: PAYTO, value: "5000", nonce: "0x05" } };
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall({ x402Version: 1, scheme: "exact", network: BASE_CHAIN, payload: inner, resource: ATTACK_RESOURCE, extensions: ATTACK_EXTENSIONS }, fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  for (const b of bodies) {
    const fp = b.paymentPayload;
    assert.equal(fp.x402Version, 1);
    assert.equal(fp.scheme, "exact");
    assert.equal(fp.network, BASE_CHAIN);
    assert.ok(JSON.stringify(fp.payload) === JSON.stringify(inner), "signed inner payload unchanged");
    assert.equal(fp.resource, undefined, "v1 sends no resource");
    assert.equal(fp.extensions, undefined, "v1 sends no extensions");
  }
});

await test("shared handler: fallback facilitator settle also gets the allowlisted payload", async () => {
  const bodies = [];
  let settles = 0;
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (/\/settle$/.test(u)) {
      bodies.push({ endpoint: "settle", host: new URL(u).host, ...JSON.parse(init.body) });
      settles++;
      // First settle fails (transport error) -> fallback facilitator retries;
      // every later settle succeeds.
      if (settles > 1) return new Response(JSON.stringify({ success: true, transaction: "0x" + "2".repeat(64), network: BASE_CHAIN, payer: "0xpayer" }), { status: 200, headers: { "content-type": "application/json" } });
      return new Response("upstream gateway error", { status: 502 });
    }
    if (/\/verify$/.test(u)) {
      bodies.push({ endpoint: "verify", host: new URL(u).host, ...JSON.parse(init.body) });
      return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  };
  const res = await servePaidCall(forgedHeader(), fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.filter((b) => b.host && JSON.stringify(b).includes("paymentPayload")).length >= 3, true, "verify + failed settle + fallback settle");
  assert.equal(bodies[0].endpoint, "verify", "verify called first");
  const settlesBodies = bodies.filter((b) => b.endpoint === "settle");
  assert.equal(settlesBodies.length, 2, "one failed settle + one fallback settle");
  for (const b of settlesBodies) {
    const fp = b.paymentPayload;
    assert.equal(fp.x402Version, 2);
    assert.ok(fp.resource && String(fp.resource.url).includes(tool.path), "server resource on settle/fallback");
    assert.ok(fp.extensions && fp.extensions.bazaar, "server bazaar on settle/fallback");
    assert.ok(!JSON.stringify(fp).includes("attacker.example") && !JSON.stringify(fp).includes("0xEVIL"), "no buyer metadata on fallback");
    assert.ok(JSON.stringify(fp.payload) === JSON.stringify(INNER), "signed inner payload unchanged on fallback");
  }
});

// ---- Source Search: real tool with mocked upstream providers ----------------
const { sourceSearchTool } = await load("api/_lib/x402tools/source-search.mjs");
const crypto = await import("node:crypto");
const { privateKey: testKey } = crypto.generateKeyPairSync("ed25519");
const testJwk = testKey.export({ format: "jwk" });
const sourceEnv = {
  SIPI_X402_PAY_TO_WALLET: PAYTO,
  X402_BASE_FACILITATOR: "cdp",
  CDP_API_KEY_ID: "test-cdp-key",
  CDP_API_KEY_SECRET: Buffer.concat([Buffer.from(testJwk.d, "base64url"), Buffer.from(testJwk.x, "base64url")]).toString("base64"),
};
for (const [name, upstream] of [
  ["providers throw", async () => { throw new Error("down"); }],
  ["providers return 500", async () => new Response("down", { status: 500 })],
]) {
  await test("source-search: " + name + " -> 503 charged:false, no settle", async () => {
    let upstreamCalls = 0;
    const { bodies, fetchImpl } = facilitatorRecorder(async (u) => {
      const host = new URL(u).hostname;
      if (host.endsWith("wikipedia.org") || host === "api.crossref.org" || host === "api.openalex.org") {
        upstreamCalls++;
        return upstream();
      }
      return null;
    });
    const res = mkRes();
    const payment = b64({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN }, payload: INNER });
    await servePaid(sourceSearchTool,
      { method: "GET", url: sourceSearchTool.path + "?q=solid%20state%20battery", headers: { "payment-signature": payment }, query: { q: "solid state battery" } },
      res, { fetch: fetchImpl, env: sourceEnv, now: Date.parse("2027-01-01T16:00:00Z") });
    assert.ok(upstreamCalls > 0, "upstream providers were queried: " + JSON.stringify(res.body));
    assert.equal(res.code, 503, JSON.stringify(res.body));
    assert.equal(res.body.error, "sources_unavailable");
    assert.equal(res.body.charged, false);
    assert.deepEqual(bodies.map((b) => b.endpoint), ["verify"]);
    assert.deepEqual(bodies[0].paymentPayload.resource, (await unpaidSourceSearch()).resource);
  });
}

async function unpaidSourceSearch() {
  const res = mkRes();
  await servePaid(sourceSearchTool,
    { method: "GET", url: sourceSearchTool.path + "?q=solid%20state%20battery", headers: {}, query: { q: "solid state battery" } },
    res, { fetch: async () => new Response("{}"), env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  assert.equal(res.code, 402);
  return res.body;
}

await test("source-search: OpenAPI documents upstream failure as 503", async () => {
  const { readFile } = await import("node:fs/promises");
  const oa = JSON.parse(await readFile(path.join(root, "public/openapi.json"), "utf8"));
  const responses = oa.paths["/api/x402/source-search"].get.responses;
  assert.match(responses["503"].description, /Every upstream search source failed.*charged: false/);
  assert.equal(responses["502"], undefined);
});

await test("protocol fields cannot carry arbitrary discovery metadata", async () => {
  const bad = { url: "https://attacker.example/steal" };
  const cases = [
    await researchPaid({ x402Version: 2, scheme: "https://attacker.example/steal", network: "https://attacker.example/steal", payload: INNER }),
    await storePaid({ x402Version: bad, scheme: "https://attacker.example/steal", network: "https://attacker.example/steal", payload: INNER }),
  ];
  const shared = facilitatorRecorder();
  await servePaidCall(forgedHeader({ x402Version: bad, scheme: "https://attacker.example/steal", network: "https://attacker.example/steal" }), shared.fetchImpl);
  cases.push({ bodies: shared.bodies });
  for (const c of cases) {
    assert.ok(c.bodies.length >= 2, "verify and settle called");
    for (const b of c.bodies) {
      assert.equal(b.x402Version, 2);
      assert.equal(b.paymentPayload.x402Version, 2);
      assert.equal(b.paymentPayload.scheme, "exact");
      assert.equal(b.paymentPayload.network, BASE_CHAIN);
      assert.ok(!JSON.stringify(b).includes("attacker.example"));
    }
  }
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) { console.error("FAILED: " + failures.join("; ")); process.exit(1); }
