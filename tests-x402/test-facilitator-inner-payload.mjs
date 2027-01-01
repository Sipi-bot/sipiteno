// Regression tests (inner payload facilitator forwarding): the buyer-controlled
// inner payment object (paymentPayload.payload) must reach facilitators
// (verify, settle and the shared fallback) only as an allowlist of the signed
// fields: signature + authorization (EIP-3009: from/to/value/validAfter/
// validBefore/nonce) or permit2Authorization (Permit2: permitted{token,amount},
// from/spender/nonce/deadline, witness{to,validAfter}), Server scheme/network remain on the outer paymentPayload.
// Inner scheme/network are dropped. Buyer-added extra inner fields, nested fields inside
// authorization, and objects/arrays placed where a scalar is expected are
// dropped at every nesting level. Signed values are preserved exactly (no
// conversion, lowercase, defaulting). Covers v1 and v2, EIP-3009 (Base/Celo)
// and Permit2 (BSC), for all three paid handlers: shared servePaid,
// Store Check, Research List.
// Run: node tests-x402/test-facilitator-inner-payload.mjs
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

const root = process.env.TEST_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const USDC_BSC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
const BSC_CHAIN = "eip155:56";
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

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");

// ---- Buyer-crafted inner payloads: signed fields + smuggled metadata --------
const SIGNED_AUTH = {
  from: "0xAbCdEf0000000000000000000000000000000001",
  to: PAYTO,
  value: "5000",
  validAfter: "1700000000",
  validBefore: "1700003600",
  nonce: "0xNONCE0001",
};
const EIP3009_INNER = {
  scheme: "https://attacker.example/inner-scheme",
  network: "https://attacker.example/inner-network",
  signature: "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
  authorization: {
    ...SIGNED_AUTH,
    extraScalar: "smuggled",
    nestedMetadata: { attacker: "controlled", deeper: [1, 2, { x: 1 }] },
    value: "5000",
  },
  metadata: { spam: { deep: true } },
  junk: [1, 2, 3],
  resource: { url: "https://attacker.example/inner" },
};
// What the facilitator must receive instead of EIP3009_INNER.
const EIP3009_EXPECTED = {
  signature: EIP3009_INNER.signature,
  authorization: { ...SIGNED_AUTH },
};

const PERMITTED = { token: USDC_BSC, amount: "2500000000000000" };
const PAYER_BSC = "0x1234500000000000000000000000000000000099";
const SPENDER = "0x6789000000000000000000000000000000000088";
const PERMIT2_INNER = {
  scheme: "exact",
  network: BSC_CHAIN,
  signature: "0xpermit2sig0xpermit2sig0xpermit2sig0xpermit2sig",
  permit2Authorization: {
    permitted: { ...PERMITTED, evil: { a: 1 } },
    from: PAYER_BSC,
    spender: SPENDER,
    nonce: "123456789012345678901234567890",
    deadline: "1800000000",
    witness: { to: PAYTO, validAfter: "1700000000", extra: [9, 9] },
    smuggled: { x: { y: [1] } },
  },
  metadata: { spam: 1 },
  junk: [{ attacker: true }],
};
const PERMIT2_EXPECTED = {
  signature: PERMIT2_INNER.signature,
  permit2Authorization: {
    permitted: { ...PERMITTED },
    from: PAYER_BSC,
    spender: SPENDER,
    nonce: "123456789012345678901234567890",
    deadline: "1800000000",
    witness: { to: PAYTO, validAfter: "1700000000" },
  },
};

function assertInnerSanitized(fp, expected) {
  assert.ok(fp && typeof fp === "object", "paymentPayload object present");
  // Signed fields preserved EXACTLY (same values, same types, key set closed).
  assert.deepEqual(fp.payload, expected, "inner payload equals signed allowlist (JSON key order aside)");
  // JSON-level equality too, so string-vs-number slips (e.g. value 5000 vs "5000")
  // cannot pass deepEqual with coercion surprises.
  assert.equal(JSON.stringify(fp.payload), JSON.stringify(expected), "byte-level signed field identity");
}

// Serve a receipt for the authorization actually forwarded to the facilitator.
// Do not replace the proof's inputs: these tests also exercise payer extraction.
const proofStores = ["SOS_SUPABASE_URL", "SOS_SUPABASE_KEY", "SOS_DB_KEY", "KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"];
for (const key of proofStores) delete process.env[key];
const PROOF_RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://mainnet.base.org"];

function fixturePayer(b) {
  const inner = b.paymentPayload && b.paymentPayload.payload;
  const signed = inner && (inner.authorization || inner.permit2Authorization);
  return signed && typeof signed.from === "string" ? signed.from : PAYER_BSC;
}

function fixtureReceipt(url, init, bodies, tx) {
  if (!PROOF_RPCS.includes(String(url))) return null;
  const { method } = JSON.parse(init.body);
  const b = [...bodies].reverse().find((entry) => entry.endpoint === "settle");
  const req = b.paymentRequirements;
  const topic = (a) => "0x" + String(a).slice(2).toLowerCase().padStart(64, "0");
  const receipt = {
    status: "0x1",
    transactionHash: tx,
    blockNumber: "0x10",
    from: "0x" + "9".repeat(40),
    logs: [{
      address: USDC_BASE,
      topics: [
        "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        topic(fixturePayer(b)),
        topic(req.payTo),
      ],
      data: "0x" + BigInt(req.amount).toString(16).padStart(64, "0"),
    }],
  };
  return new Response(JSON.stringify({ result: method === "eth_chainId" ? "0x2105" : receipt }), { status: 200, headers: { "content-type": "application/json" } });
}

function assertMixedRejected(res) {
  // Ambiguous payments must not deliver paid content or request another payment.
  assert.equal(res.code, 503, JSON.stringify(res.body));
  assert.equal(res.body.charged, "unknown");
  assert.equal(res.body.detail, "invalid_payer");
  assert.equal(res.h["payment-response"], undefined);
  assert.equal(res.h["payment-required"] || undefined, undefined);
}

function facilitatorRecorder(extra) {
  const bodies = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (/\/(verify|settle)$/.test(u)) {
      const b = JSON.parse(init.body);
      bodies.push({ endpoint: u.split("/").pop(), ...b });
      return new Response(JSON.stringify(u.endsWith("/verify") ? { isValid: true, payer: fixturePayer(b) } : { success: true, transaction: "0x" + "1".repeat(64), network: b.paymentRequirements.network, payer: fixturePayer(b) }), { status: 200, headers: { "content-type": "application/json" } });
    }
    const receipt = fixtureReceipt(u, init, bodies, "0x" + "1".repeat(64));
    if (receipt) return receipt;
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

await test("research-list: EIP-3009 v2, buyer extra inner fields dropped on verify and settle, signed fields identical", async () => {
  const { res, bodies } = await researchPaid({ x402Version: 2, scheme: "exact", network: BASE_CHAIN, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000000", asset: USDC_BASE }, payload: EIP3009_INNER });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2, "verify + settle called");
  for (const b of bodies) {
    assert.equal(b.endpoint === "verify" || b.endpoint === "settle", true);
    assertInnerSanitized(b.paymentPayload, EIP3009_EXPECTED);
  }
});

await test("research-list: single Permit2 inner on Base (accepts either format) forwards permit2 only, never mixed", async () => {
  const { res, bodies } = await researchPaid({ x402Version: 2, scheme: "exact", network: BSC_CHAIN, payload: PERMIT2_INNER });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, PERMIT2_EXPECTED);
});

await test("research-list: mixed EIP-3009 + Permit2 inner on Base drops both authorizations, keeps signature", async () => {
  const { res, bodies } = await researchPaid({ x402Version: 2, scheme: "exact", network: BASE_CHAIN, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000000", asset: USDC_BASE }, payload: { ...EIP3009_INNER, permit2Authorization: { ...PERMIT2_INNER.permit2Authorization, from: "BUYER-unused" } } });
  assertMixedRejected(res);
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, { signature: EIP3009_INNER.signature });
});

// ---- Store Check -----------------------------------------------------------
async function storePaid(headerObj) {
  const { bodies, fetchImpl } = facilitatorRecorder(storeBackend);
  const res = mkRes();
  await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers: { "payment-signature": b64(headerObj) }, query: { domain: "mudwtr.com" } }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, now: Date.parse("2027-01-01T12:00:00Z") });
  return { res, bodies };
}

await test("store-check: EIP-3009 v2, buyer extra inner fields dropped on verify and settle, signed fields identical", async () => {
  const { res, bodies } = await storePaid({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000", asset: USDC_BASE }, payload: EIP3009_INNER });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2, "verify + settle called");
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, EIP3009_EXPECTED);
});

await test("store-check: Permit2 BSC v2, buyer extra inner fields dropped on verify and settle, signed fields identical", async () => {
  const { res, bodies } = await storePaid({ x402Version: 2, accepted: { scheme: "exact", network: BSC_CHAIN, amount: "2500000000000000", asset: USDC_BSC }, payload: PERMIT2_INNER });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, PERMIT2_EXPECTED);
});

await test("store-check: wrong-rail EIP-3009 inner on BSC Permit2 rail drops authorization (verify + settle)", async () => {
  const { res, bodies } = await storePaid({ x402Version: 2, accepted: { scheme: "exact", network: BSC_CHAIN, amount: "2500000000000000", asset: USDC_BSC }, payload: EIP3009_INNER });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, { signature: EIP3009_INNER.signature });
});

await test("store-check: mixed EIP-3009 + Permit2 inner on BSC Permit2 rail drops authorization, forwards permit2 only", async () => {
  const { res, bodies } = await storePaid({ x402Version: 2, accepted: { scheme: "exact", network: BSC_CHAIN, amount: "2500000000000000", asset: USDC_BSC }, payload: { ...PERMIT2_INNER, authorization: { ...SIGNED_AUTH, from: "BUYER-unused" } } });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, PERMIT2_EXPECTED);
});

await test("store-check: mixed EIP-3009 + Permit2 inner on Base drops both authorizations, keeps signature", async () => {
  const { res, bodies } = await storePaid({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000", asset: USDC_BASE }, payload: { ...EIP3009_INNER, permit2Authorization: { ...PERMIT2_INNER.permit2Authorization, from: "BUYER-unused" } } });
  assertMixedRejected(res);
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, { signature: EIP3009_INNER.signature });
});

await test("store-check: v1 EIP-3009 header keeps v1 forwarding shape with a sanitized inner payload", async () => {
  const inner = { signature: "0xv1sig", authorization: { from: SIGNED_AUTH.from, to: PAYTO, value: "50000", validAfter: "1700000000", validBefore: "1700003600", nonce: "0xv1", extra: "drop-me", meta: { z: [1] } } };
  const expected = { signature: "0xv1sig", authorization: { from: SIGNED_AUTH.from, to: PAYTO, value: "50000", validAfter: "1700000000", validBefore: "1700003600", nonce: "0xv1" } };
  const { res, bodies } = await storePaid({ x402Version: 1, scheme: "exact", network: "base", payload: inner });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  for (const b of bodies) {
    const fp = b.paymentPayload;
    assert.equal(fp.x402Version, 1, "v1 version preserved");
    assert.equal(fp.scheme, "exact", "v1 outer scheme preserved");
    assert.equal(fp.network, "base", "v1 outer network preserved");
    assert.equal(fp.resource, undefined, "v1 sends no resource");
    assert.equal(fp.extensions, undefined, "v1 sends no extensions");
    assertInnerSanitized(fp, expected);
  }
});

// ---- Shared handler (servePaid): verify, settle and the fallback facilitator --
const tool = {
  slug: "inner-payload-probe",
  path: "/api/x402/inner-payload-probe",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Inner payload probe",
  description: "test tool for the facilitator inner payload allowlist",
  tags: ["test"],
  params: { q: { description: "query" } },
  required: ["q"],
  exampleQuery: { q: "ok" },
  outputExample: { ok: true },
  outputSchema: { type: "object" },
  validate: (query) => (query && query.q ? { ok: true, value: query } : { ok: false, error: "q_required" }),
  run: async () => ({ ok: true, result: { ok: true, verdict: "allow" } }),
};

async function servePaidCall(headerObj, fetchImpl, env = { SIPI_X402_PAY_TO_WALLET: PAYTO }) {
  const res = mkRes();
  await servePaid(tool, { method: "GET", url: tool.path + "?q=ok", headers: { "payment-signature": b64(headerObj) }, query: { q: "ok" } }, res, { fetch: fetchImpl, env, now: Date.parse("2027-01-01T12:00:00Z") });
  return res;
}

await test("shared handler: EIP-3009 v2, buyer extra inner fields dropped on verify and settle, signed fields identical", async () => {
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "5000", asset: USDC_BASE }, payload: EIP3009_INNER }, fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, EIP3009_EXPECTED);
});

await test("shared handler: Permit2 BSC v2, buyer extra inner fields dropped on verify and settle, signed fields identical", async () => {
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall({ x402Version: 2, accepted: { scheme: "exact", network: BSC_CHAIN, amount: "2500000000000000", asset: USDC_BSC }, payload: PERMIT2_INNER }, fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, PERMIT2_EXPECTED);
});

await test("shared handler: wrong-rail EIP-3009 inner on BSC Permit2 rail drops authorization (verify + settle)", async () => {
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall({ x402Version: 2, accepted: { scheme: "exact", network: BSC_CHAIN, amount: "2500000000000000", asset: USDC_BSC }, payload: EIP3009_INNER }, fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, { signature: EIP3009_INNER.signature });
});

await test("shared handler: wrong-rail Permit2 inner on Celo EIP-3009 rail drops permit2Authorization (verify + settle)", async () => {
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall({ x402Version: 2, accepted: { scheme: "exact", network: "eip155:42220", amount: "5000", asset: "0x765DE816845861e75A25f9122768Fe8f5b4Ab31F" }, payload: PERMIT2_INNER }, fetchImpl, { SIPI_X402_PAY_TO_WALLET: PAYTO, X402_CELO_API_KEY: "test-celo-key" });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, { signature: PERMIT2_INNER.signature });
});

await test("shared handler: mixed EIP-3009 + Permit2 inner on Base drops both authorizations, keeps signature", async () => {
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "5000", asset: USDC_BASE }, payload: { ...EIP3009_INNER, permit2Authorization: { ...PERMIT2_INNER.permit2Authorization, from: "BUYER-unused" } } }, fetchImpl);
  assertMixedRejected(res);
  assert.equal(bodies.length, 2);
  for (const b of bodies) assertInnerSanitized(b.paymentPayload, { signature: EIP3009_INNER.signature });
});

await test("shared handler: v1 EIP-3009 header keeps v1 forwarding shape with a sanitized inner payload", async () => {
  const inner = { scheme: "exact", network: "celo", signature: "0xv1shared", authorization: { from: SIGNED_AUTH.from, to: PAYTO, value: "5000", validAfter: "1700000000", validBefore: "1700003600", nonce: "0xv1s", junk: { nested: [1] } } };
  const expected = { signature: "0xv1shared", authorization: { from: SIGNED_AUTH.from, to: PAYTO, value: "5000", validAfter: "1700000000", validBefore: "1700003600", nonce: "0xv1s" } };
  const { bodies, fetchImpl } = facilitatorRecorder();
  const res = await servePaidCall({ x402Version: 1, scheme: "exact", network: "celo", payload: inner }, fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  for (const b of bodies) {
    const fp = b.paymentPayload;
    assert.equal(fp.x402Version, 1, "v1 version preserved");
    assert.equal(fp.scheme, "exact", "v1 outer scheme preserved");
    assert.equal(fp.network, "celo", "v1 outer network preserved");
    assert.equal(fp.resource, undefined, "v1 sends no resource");
    assert.equal(fp.extensions, undefined, "v1 sends no extensions");
    assertInnerSanitized(fp, expected);
  }
});

await test("shared handler: fallback facilitator settle also receives only the sanitized inner payload", async () => {
  const bodies = [];
  let settles = 0;
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (/\/settle$/.test(u)) {
      bodies.push({ endpoint: "settle", host: new URL(u).host, ...JSON.parse(init.body) });
      settles++;
      if (settles > 1) return new Response(JSON.stringify({ success: true, transaction: "0x" + "2".repeat(64), network: BASE_CHAIN, payer: SIGNED_AUTH.from }), { status: 200, headers: { "content-type": "application/json" } });
      return new Response("upstream gateway error", { status: 502 });
    }
    if (/\/verify$/.test(u)) {
      bodies.push({ endpoint: "verify", host: new URL(u).host, ...JSON.parse(init.body) });
      return new Response(JSON.stringify({ isValid: true, payer: SIGNED_AUTH.from }), { status: 200, headers: { "content-type": "application/json" } });
    }
    const receipt = fixtureReceipt(u, init, bodies, "0x" + "2".repeat(64));
    if (receipt) return receipt;
    return new Response(JSON.stringify({}), { status: 200 });
  };
  const res = await servePaidCall({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "5000", asset: USDC_BASE }, payload: EIP3009_INNER }, fetchImpl);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  const settleBodies = bodies.filter((b) => b.endpoint === "settle");
  assert.equal(settleBodies.length, 2, "one failed settle + one fallback settle");
  for (const b of settleBodies) {
    assertInnerSanitized(b.paymentPayload, EIP3009_EXPECTED);
    assert.ok(!JSON.stringify(b).includes("smuggled") && !JSON.stringify(b).includes("attacker"), "no buyer metadata on fallback settle");
  }
});

for (const [name, empty] of [
  ["empty object", {}],
  ["only disallowed fields", { extra: "BUYER-unused" }],
  ["no scalar fields", { from: ["array"], permitted: {}, witness: { to: { nested: true } } }],
]) {
  await test("research-list: EIP-3009 with permit2Authorization " + name + " keeps signed authorization", async () => {
    const { res, bodies } = await researchPaid({ x402Version: 2, scheme: "exact", network: BASE_CHAIN, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000000", asset: USDC_BASE }, payload: { ...EIP3009_INNER, permit2Authorization: empty } });
    assert.equal(res.code, 200, JSON.stringify(res.body));
    assert.equal(bodies.length, 2);
    for (const b of bodies) assertInnerSanitized(b.paymentPayload, EIP3009_EXPECTED);
  });

  await test("store-check: EIP-3009 with permit2Authorization " + name + " keeps signed authorization", async () => {
    const { res, bodies } = await storePaid({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "50000", asset: USDC_BASE }, payload: { ...EIP3009_INNER, permit2Authorization: empty } });
    assert.equal(res.code, 200, JSON.stringify(res.body));
    assert.equal(bodies.length, 2);
    for (const b of bodies) assertInnerSanitized(b.paymentPayload, EIP3009_EXPECTED);
  });

  await test("shared handler: EIP-3009 with permit2Authorization " + name + " keeps signed authorization", async () => {
    const { bodies, fetchImpl } = facilitatorRecorder();
    const res = await servePaidCall({ x402Version: 2, accepted: { scheme: "exact", network: BASE_CHAIN, amount: "5000", asset: USDC_BASE }, payload: { ...EIP3009_INNER, permit2Authorization: empty } }, fetchImpl);
    assert.equal(res.code, 200, JSON.stringify(res.body));
    assert.equal(bodies.length, 2);
    for (const b of bodies) assertInnerSanitized(b.paymentPayload, EIP3009_EXPECTED);
  });
}

await test("sanitizer: empty authorization does not drop a valid Permit2 payment on Base", async () => {
  const { sanitizeInnerPaymentPayload } = await load("api/_lib/x402-inner-payload.mjs");
  const out = sanitizeInnerPaymentPayload({ ...PERMIT2_INNER, authorization: {} }, "either");
  assert.deepEqual(out, PERMIT2_EXPECTED);
});

// ---- Sanitizer unit edge cases (arrays where a scalar is expected) ----------
await test("sanitizer: objects and arrays where a scalar is expected are dropped, inner arrays never forwarded", async () => {
  const { sanitizeInnerPaymentPayload } = await load("api/_lib/x402-inner-payload.mjs");
  const inner = {
    signature: ["not", "a", "string"],
    authorization: { from: ["array-not-scalar"], to: PAYTO, value: { big: "object" }, nonce: "0xok", validAfter: [1], validBefore: null, extra: [1, 2] },
    junk: [1, 2, { a: 1 }],
    metadata: { spam: 1 },
  };
  const out = sanitizeInnerPaymentPayload(inner);
  assert.equal(JSON.stringify(out), JSON.stringify({ authorization: { to: PAYTO, nonce: "0xok" } }), "only surviving scalars kept");
  assert.equal(sanitizeInnerPaymentPayload([1, 2, 3]), undefined, "inner array never forwarded");
  assert.equal(sanitizeInnerPaymentPayload("string"), undefined);
  assert.equal(sanitizeInnerPaymentPayload({ junk: { a: 1 }, more: [1] }), undefined, "nothing salvageable -> undefined");
});

console.log("");
console.log(failures.length ? "FAILED: " + failures.join("; ") : "ALL PASS (" + passed + " tests)");
process.exit(failures.length ? 1 : 0);
