import "./fixtures/legacy-settlement-proof.mjs";
// Offline regression tests: Store Check settles only on a real result, on every rail.
// Run: node tests-x402/test-store-check-charge-gate.mjs
import assert from "node:assert/strict";
import { register, registerHooks } from "node:module";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
for (const k of Object.keys(process.env)) {
  if (/^(SOS_|CDP_|SIPI_|X402_|TEMPO_|MPP_|AGENTMAIL_|DATABASE_|POSTGRES|NEON|STRIPE)/.test(k) || /RECEIPT|SIGNING|PRIVATE_KEY/.test(k)) delete process.env[k];
}
Object.assign(process.env, { SIPI_X402_PAY_TO_WALLET: PAYTO, TEMPO_RAIL: "on" });

// Replace only the Tempo settlement bridge, so no payment can be broadcast.
const mockTempo = [
  "export async function tempoChallengeFor() { return null; }",
  "export function hasTempoCredential(req) { return Boolean(req.headers['payment-authorization'] || /^Payment\\s/i.test(String(req.headers.authorization || ''))); }",
  "export async function precheckTempoPayment() { return { ok: true }; }",
  "export async function verifyTempoPayment(tool) { globalThis.__storeCheckTempo.push(tool); return { ok: true, payer: 'mock-tempo-payer', receipt: { tx: '0xmocktempo' } }; }",
].join("\n");
const loader = [
  "export async function load(url, context, nextLoad) {",
  "  if (url.endsWith('/api/_lib/x402-tempo.mjs')) return { format: 'module', shortCircuit: true, source: " + JSON.stringify(mockTempo) + " };",
  "  return nextLoad(url, context);",
  "}",
].join("\n");
if (typeof registerHooks === "function") {
  registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith("/api/_lib/x402-tempo.mjs")) return { format: "module", shortCircuit: true, source: mockTempo };
      return nextLoad(url, context);
    },
  });
} else {
  register("data:text/javascript," + encodeURIComponent(loader), import.meta.url);
}

const unexpected = [];
globalThis.fetch = async (url) => {
  unexpected.push(String(url));
  throw new Error("network disabled in Store Check tests");
};

const { default: storeCheck } = await import("../api/x402-store-check.mjs");
const { default: preview } = await import("../api/x402-store-check-preview.mjs");

function response(body, status = 200) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status, headers: { "content-type": "application/json" },
  });
}

const failed = {
  domain: "razor.com",
  checked_at: "2027-01-01 15:00 UTC",
  questions: [
    { key: "cutoff", answer: "https://razor.com/api/mcp returned 404", verdict: "error", source_url: null, found: false },
    { key: "returns", answer: "https://razor.com/api/mcp returned 404", verdict: "error", source_url: null, found: false },
  ],
  score: 0,
  verdict_label: "Store unreachable",
};
const real = {
  domain: "mudwtr.com",
  checked_at: "2027-01-01 15:00 UTC",
  questions: [
    { key: "cutoff", answer: "No cutoff date is stated.", verdict: "missing", source_url: null, found: false },
    { key: "returns", answer: "30 days", verdict: "present", source_url: "https://mudwtr.com/policies/refund-policy", found: true },
  ],
  score: 1,
  verdict_label: "Half-ready",
};

function x402Headers(network) {
  return {
    "payment-signature": Buffer.from(JSON.stringify({
      x402Version: 2,
      accepted: { scheme: "exact", network, payTo: PAYTO },
      payload: { signature: "0x00" },
    })).toString("base64"),
  };
}
const rails = {
  "x402-base": x402Headers("eip155:8453"),
  "x402-legacy": { "x-payment": x402Headers("eip155:8453")["payment-signature"] },
  "x402-payai-window": x402Headers("eip155:8453"),
  "x402-bsc": x402Headers("eip155:56"),
  "x402-celo": x402Headers("eip155:42220"),
  "tempo": { authorization: "Payment mock-credential" },
  "tempo-payment-authorization": { "payment-authorization": "Payment mock-credential" },
};

let seq = 0;
// Deterministic public DNS for the audit's SSRF guard, so the test does not depend
// on the system resolver. Production DNS pinning and SSRF checks are untouched.
const deterministicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
// fixture "woo": razor.com (and mudwtr.com) serve a real WooCommerce homepage.
// fixture "down": the homepage is unreadable (fetch throws).
async function call(rail, body, status = 200, fixture = "woo") {
  const settles = [];
  const logs = [];
  globalThis.__storeCheckTempo = settles;
  const domain = body && typeof body === "object" && body.domain ? body.domain : "razor.com";
  const mockFetch = async (url, init) => {
    const u = String(url);
    if (/^https:\/\/(www\.)?(razor|mudwtr)\.com\//.test(u)) {
      unexpected.push(u); // store reads are expected; recorded for the reads assertion
      if (fixture === "down") throw new Error("mock: homepage unreadable");
      const path = new URL(u).pathname + new URL(u).search;
      if (path === "/") {
        return new Response(
          '<!doctype html><html><head><title>Razor - Electric Scooters, Bikes and Accessories</title>' +
          '<meta name="generator" content="WooCommerce 11.4.1">' +
          '<link rel="stylesheet" href="/wp-content/plugins/woocommerce/assets/css/woocommerce.css"></head>' +
          '<body><h1>Razor electric scooters</h1><a href="/product/razor-c25/">Razor C25</a></body></html>',
          { status: 200, headers: { "content-type": "text/html; charset=utf-8" } },
        );
      }
      return new Response("nope", { status: 404, headers: { "content-type": "text/plain" } });
    }
    if (u.startsWith("https://store-check.fly.dev/api/check")) {
      if (status === 0) throw new Error("mock network failure");
      return response(body, status);
    }
    if (u.endsWith("/verify")) return response({ isValid: true, payer: "0xpayer" });
    if (u.endsWith("/settle")) {
      const p = JSON.parse(init.body);
      settles.push({ url: u, network: p.paymentRequirements.network });
      return response({ success: true, transaction: "0xtx", network: p.paymentRequirements.network, payer: "0xpayer" });
    }
    if (u === "https://db.invalid/rest/v1/rpc/sos_sipiteno_pg") {
      const p = JSON.parse(init.body);
      if (p.p_query.includes("INSERT INTO public.call_log")) logs.push(p.p_params);
      return response([]);
    }
    unexpected.push(u);
    throw new Error("unexpected fetch: " + u);
  };
  const res = {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
  const ip = "test-" + (++seq);
  const path = rail === "preview" ? "/api/x402-store-check-preview" : "/api/x402-store-check";
  const req = {
    method: "GET", url: path + "?domain=" + domain, query: { domain },
    headers: { "x-forwarded-for": ip, ...(rails[rail] || {}) },
  };
  const deps = {
    fetch: mockFetch,
    env: {
      SIPI_X402_PAY_TO_WALLET: PAYTO,
      X402_CELO_API_KEY: "mock-celo-key",
      SOS_SUPABASE_URL: "https://db.invalid",
      SOS_SUPABASE_KEY: "mock",
      SOS_DB_KEY: "mock",
    },
    now: Date.parse(rail === "x402-payai-window" ? "2027-01-09T01:00:00Z" : "2027-01-01T12:00:00Z"),
    lookup: deterministicLookup,
  };
  await (rail === "preview" ? preview : storeCheck)(req, res, deps);
  return { res, settles, logs };
}

let passed = 0, failedCount = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("PASS " + name); }
  catch (e) { failedCount++; console.error("FAIL " + name + ": " + e.message); }
}

if (process.argv.includes("--repro")) {
  for (const rail of ["x402-base", "x402-bsc", "x402-celo", "tempo", "preview"]) {
    const { res, settles } = await call(rail, failed);
    console.log(JSON.stringify({
      rail, status: res.code, settlements: settles.length,
      charged: res.body?.charged ?? res.body?.x402?.paid ?? null,
      would_charge: res.body?.would_charge, error: res.body?.error,
    }));
  }
} else {
  const nonReal = [
    // Retained case: razor.com with two Shopify 404s AND an unreadable homepage is
    // still not charged (424, no settle). The readable-Woo variant is tested below.
    ["razor.com two 404s, unreadable homepage", failed],
    ["empty questions", { ...failed, questions: [] }],
    ["questions without verdicts", { ...failed, questions: [{ key: "cutoff", answer: "404" }, { key: "returns", answer: "404" }] }],
    ["malformed question entries", { ...failed, questions: [null, failed.questions[0]] }],
  ];
  const realCases = [
    ["real mixed result", real],
    ["real result with only missing answers", { ...real, questions: real.questions.map((q) => ({ ...q, verdict: "missing", found: false })), score: 0 }],
    ["real result with one failed question", { ...real, questions: [real.questions[0], failed.questions[1]] }],
  ];
  const unavailable = [
    ["backend 503", { error: "unavailable" }, 503],
    ["backend invalid JSON", "not json", 200],
    ["backend unreachable", null, 0],
  ];

  for (const rail of Object.keys(rails)) {
    for (const [name, body] of nonReal) {
      await test(rail + ": " + name + " -> 424, no settle", async () => {
        const { res, settles, logs } = await call(rail, body, 200, "down");
        assert.equal(res.code, 424, JSON.stringify({ status: res.code, settlements: settles.length, body: res.body }));
        assert.equal(settles.length, 0);
        assert.equal(res.body.error, "store_unreachable");
        assert.equal(res.body.charged, false);
        assert.equal(res.h["payment-response"], undefined);
        assert.equal(res.h["x-tempo-settled"], undefined);
        assert.equal(logs.length, 1);
        assert.equal(logs[0][1], 424);
        assert.equal(logs[0][3], null);
      });
    }
    for (const [name, body] of realCases) {
      await test(rail + ": " + name + " -> 200, settle once", async () => {
        const { res, settles } = await call(rail, body);
        assert.equal(res.code, 200, JSON.stringify(res.body));
        assert.equal(settles.length, 1);
        assert.equal(res.body.x402.paid, true);
        assert.equal(res.body.x402.amount, "0.05");
        if (rail.startsWith("tempo")) assert.equal(settles[0].priceAtomic, "50000");
      });
    }
    for (const [name, body, status] of unavailable) {
      await test(rail + ": " + name + " -> 502, no settle", async () => {
        const { res, settles } = await call(rail, body, status, "down");
        assert.equal(res.code, 502);
        assert.equal(settles.length, 0);
        assert.equal(res.body.charged, false);
      });
    }
  }

  for (const [name, body] of [...nonReal, ...unavailable.map(([n, b, s]) => [n, b, s])]) {
    const un = unavailable.find((u) => u[0] === name);
    await test("preview: " + name + " -> would_charge false", async () => {
      const { res, settles } = await call("preview", body, un ? un[2] : 200, "down");
      assert.equal(res.code, 200);
      assert.equal(res.body.preview, true);
      assert.equal(res.body.charged, false);
      assert.equal(res.body.would_charge, false, JSON.stringify(res.body));
      assert.match(res.body.decision, /would NOT be charged/);
      assert.equal(settles.length, 0);
    });
  }
  for (const [name, body] of realCases) {
    await test("preview: " + name + " -> would_charge true", async () => {
      const { res, settles } = await call("preview", body);
      assert.equal(res.code, 200);
      assert.equal(res.body.charged, false);
      assert.equal(res.body.would_charge, true);
      assert.match(res.body.decision, /would settle/);
      assert.equal(settles.length, 0);
    });
  }
  // PR #138 QA round 3 (per Sipi): charging a reachable WooCommerce store, even when
  // both Shopify endpoints (/api/mcp questions) return 404, is INTENDED. The fixture
  // mocks a real WooCommerce homepage for razor.com, so these cases settle.
  for (const rail of Object.keys(rails)) {
    await test(rail + ": razor.com WooCommerce homepage with two Shopify 404s -> 200, one settlement", async () => {
      const { res, settles } = await call(rail, failed);
      assert.equal(res.code, 200, JSON.stringify(res.body));
      assert.equal(settles.length, 1);
      assert.equal(res.body.x402.paid, true);
      assert.equal(res.body.x402.amount, "0.05");
      assert.equal(res.body.agentic_health && res.body.agentic_health.store_evidence, true);
    });
  }
  await test("preview: razor.com WooCommerce homepage with two Shopify 404s -> would_charge true", async () => {
    const { res, settles } = await call("preview", failed);
    assert.equal(res.code, 200);
    assert.equal(res.body.charged, false);
    assert.equal(res.body.would_charge, true);
    assert.equal(settles.length, 0);
  });
  await test("preview: razor.com two 404s with unreadable homepage -> would_charge false", async () => {
    const { res, settles } = await call("preview", failed, 200, "down");
    assert.equal(res.code, 200);
    assert.equal(res.body.would_charge, false);
    assert.match(res.body.decision, /would NOT be charged/);
    assert.equal(settles.length, 0);
  });
  // PR #138: Store Check also reads the store's own public pages (homepage and
  // checklist documents) for the agentic health checklist. Those reads are expected;
  // anything else is still an unexpected network call.
  const storeReads = unexpected.filter((u) => /^https?:\/\/(www\.)?(razor\.com|mudwtr\.com)\//.test(u));
  const otherUnexpected = unexpected.filter((u) => !storeReads.includes(u));
  await test("homepage reads go only to the requested store", async () => assert.ok(storeReads.length > 0));
  await test("no network access", async () => assert.deepEqual(otherUnexpected, []));
  console.log("\n" + passed + " passed, " + failedCount + " failed");
  process.exitCode = failedCount ? 1 : 0;
}
