// Tests for x402-lifecycle-audit: mocked fetch covering each check, verdicts, invalid URL, cache.
// Run: node --test tests-x402/test-lifecycle-audit.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { lifecycleAuditTool, _setCache } from "../api/_lib/x402tools/x402-lifecycle-audit.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
const URL = "https://seller.example.com/api/x402/paid-tool";
const PREVIEW = "https://seller.example.com/api/x402/paid-tool-preview";

const fresh = () => _setCache(null);

const challenge = (over = {}) => ({
  x402Version: 2,
  error: "X402_PAYMENT_REQUIRED",
  paymentHeader: "PAYMENT-REQUIRED",
  facilitator: "https://facilitator.example.com",
  howto: "sign the payment, retry with the header; feedback or refund: support@seller.example.com",
  feedback: "support@seller.example.com",
  accepts: [{
    scheme: "exact", network: "eip155:8453",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    amount: "6000", payTo: PAYTO, maxTimeoutSeconds: 60,
  }],
  ...over,
});

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
const resp402 = (ch) => new Response(JSON.stringify(ch), { status: 402, headers: { "payment-required": b64(ch), "content-type": "application/json" } });

// makeFetch builds a mocked fetch over the audited endpoint + its -preview.
// overrides: challenge1, challenge2 (per-call 402 bodies), paidStatus (endpoint
// answers e.g. 200 instead of 402), preview (JSON body), previewStatus (non-200).
function makeFetch(overrides = {}) {
  const calls = [];
  let paidGets = 0;
  const f = async (u, o = {}) => {
    u = String(u);
    calls.push(u);
    assert.ok(!o.headers || !Object.keys(o.headers).some((h) => h.toLowerCase().includes("payment")), "bare GET must send no payment header");
    if (u === URL) {
      paidGets += 1;
      if (overrides.paidStatus != null) {
        return new Response(JSON.stringify({ data: "free?" }), { status: overrides.paidStatus, headers: { "content-type": "application/json" } });
      }
      const ch = paidGets === 1 ? (overrides.challenge1 ?? challenge()) : (overrides.challenge2 ?? challenge());
      return resp402(ch);
    }
    if (u === PREVIEW) {
      if (overrides.previewStatus != null) return new Response("boom", { status: overrides.previewStatus });
      return new Response(JSON.stringify(overrides.preview ?? { preview: { headline: "teaser only" } }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
  f.calls = calls;
  return f;
}

const check = (r, id) => r.result.checks.find((c) => c.id === id);

test("tool shape: slug, price, description house style", () => {
  assert.equal(lifecycleAuditTool.slug, "x402-lifecycle-audit");
  assert.equal(lifecycleAuditTool.priceAtomic, 3000);
  assert.equal(lifecycleAuditTool.priceLabel, "0.003");
  assert.equal(lifecycleAuditTool.method, "GET");
  assert.deepEqual(lifecycleAuditTool.required, ["url"]);
  assert.equal(lifecycleAuditTool.path, "/api/x402/x402-lifecycle-audit");
  assert.ok(lifecycleAuditTool.description.length <= 500, `description ${lifecycleAuditTool.description.length} <= 500`);
  assert.ok(lifecycleAuditTool.description.includes("x402-lifecycle-audit"));
  assert.ok(lifecycleAuditTool.description.includes("RelPay"));
});

test("validate: missing / non-http / too long url rejected, good url ok", () => {
  assert.equal(lifecycleAuditTool.validate({}).ok, false);
  assert.equal(lifecycleAuditTool.validate({ url: "" }).ok, false);
  assert.equal(lifecycleAuditTool.validate({ url: "seller.example.com/x402/tool" }).ok, false);
  assert.equal(lifecycleAuditTool.validate({ url: "ftp://seller.example.com/x402/tool" }).ok, false);
  assert.equal(lifecycleAuditTool.validate({ url: "https://seller.example.com/x402/" + "a".repeat(600) }).ok, false);
  const v = lifecycleAuditTool.validate({ url: URL });
  assert.equal(v.ok, true);
  assert.equal(v.value.url, URL);
});

test("sound: healthy endpoint passes all five checks", async () => {
  fresh();
  const f = makeFetch();
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: f });
  assert.equal(r.ok, true);
  assert.equal(r.result.verdict, "sound");
  assert.equal(r.result.passed, 5);
  assert.equal(r.result.url, URL);
  assert.ok(r.result.checked_at);
  assert.deepEqual(r.result.checks.map((c) => c.id), ["challenge_402", "replay_stable_pricing", "preview_no_leak", "support_path", "challenge_declarations"]);
  assert.ok(r.result.checks.every((c) => c.ok === true && typeof c.detail === "string"));
  assert.deepEqual(f.calls, [URL, URL, PREVIEW]);
});

test("check 1 fails when endpoint answers 200 without charging -> risky", async () => {
  fresh();
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ paidStatus: 200 }) });
  assert.equal(check(r, "challenge_402").ok, false);
  assert.ok(/without charging/.test(check(r, "challenge_402").detail));
  assert.equal(check(r, "replay_stable_pricing").ok, false);
  assert.equal(r.result.verdict, "risky");
  assert.ok(r.result.passed < 5);
});

test("check 2 fails when replay quotes a different amount -> risky (double-charge)", async () => {
  fresh();
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ challenge2: challenge({ accepts: [Object.assign(challenge().accepts[0], { amount: "9000" })] }) }) });
  const c = check(r, "replay_stable_pricing");
  assert.equal(c.ok, false);
  assert.ok(/6000/.test(c.detail) && /9000/.test(c.detail), "detail names both amounts");
  assert.equal(r.result.verdict, "risky");
  assert.ok(check(r, "challenge_402").ok, "gate itself still passed");
});

test("check 2 fails when replay quotes a different payTo -> risky", async () => {
  fresh();
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ challenge2: challenge({ accepts: [Object.assign(challenge().accepts[0], { payTo: "0x" + "b".repeat(40) })] }) }) });
  assert.equal(check(r, "replay_stable_pricing").ok, false);
  assert.equal(r.result.verdict, "risky");
});

test("check 3 fails when -preview leaks paid-shaped output (no preview/error key) -> risky", async () => {
  fresh();
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ preview: { url: URL, full: { verdict: "the entire paid answer", rows: [1, 2, 3] } } }) });
  const c = check(r, "preview_no_leak");
  assert.equal(c.ok, false);
  assert.ok(/leak/.test(c.detail));
  assert.equal(r.result.verdict, "risky");
});

test("check 3 fails when -preview is missing or non-200 -> risky", async () => {
  fresh();
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ previewStatus: 404 }) });
  assert.equal(check(r, "preview_no_leak").ok, false);
  assert.ok(/404/.test(check(r, "preview_no_leak").detail));
  assert.equal(r.result.verdict, "risky");
});

test("check 3 passes when -preview returns an error-key teaser JSON", async () => {
  fresh();
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ preview: { error: "preview requires payment", howto: "pay to unlock" } }) });
  assert.equal(check(r, "preview_no_leak").ok, true);
  assert.equal(r.result.verdict, "sound");
});

test("check 4 fails with no feedback/refund affordance -> partial", async () => {
  fresh();
  const ch = challenge();
  delete ch.feedback;
  ch.howto = "sign the payment, retry with the header";
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ challenge1: ch, challenge2: ch }) });
  assert.equal(check(r, "support_path").ok, false);
  assert.equal(check(r, "challenge_402").ok, true);
  assert.equal(check(r, "replay_stable_pricing").ok, true);
  assert.equal(check(r, "preview_no_leak").ok, true);
  assert.equal(r.result.verdict, "partial");
});

test("check 5 fails when challenge omits paymentHeader or facilitator -> partial", async () => {
  fresh();
  const ch1 = challenge();
  delete ch1.paymentHeader;
  const r1 = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ challenge1: ch1, challenge2: ch1 }) });
  assert.equal(check(r1, "challenge_declarations").ok, false);
  assert.ok(/paymentHeader/.test(check(r1, "challenge_declarations").detail));
  assert.equal(r1.result.verdict, "partial");

  fresh();
  const ch2 = challenge();
  delete ch2.facilitator;
  const r2 = await lifecycleAuditTool.run({ url: URL }, { fetch: makeFetch({ challenge1: ch2, challenge2: ch2 }) });
  assert.equal(check(r2, "challenge_declarations").ok, false);
  assert.ok(/facilitator/.test(check(r2, "challenge_declarations").detail));
});

test("402 with unparseable challenge -> gate fails -> risky", async () => {
  fresh();
  const f = async (u) => {
    if (String(u) === URL) return new Response("Payment Required", { status: 402, headers: { "content-type": "text/plain" } });
    return new Response("not found", { status: 404 });
  };
  f.calls = [];
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: f });
  assert.equal(check(r, "challenge_402").ok, false);
  assert.ok(/unparseable/.test(check(r, "challenge_402").detail));
  assert.equal(r.result.verdict, "risky");
});

test("unreachable endpoint -> ok:false, no payment taken", async () => {
  fresh();
  const f = async () => { throw new Error("ECONNREFUSED"); };
  f.calls = [];
  const r = await lifecycleAuditTool.run({ url: URL }, { fetch: f });
  assert.equal(r.ok, false);
  assert.equal(r.note, "no payment was taken");
  assert.ok(/ECONNREFUSED/.test(r.detail));
});

test("preview url derivation: trailing segment gets -preview", async () => {
  fresh();
  const u2 = "https://seller.example.com/x402/other-slug";
  const seen = [];
  const ch = challenge();
  const f = async (u) => {
    u = String(u);
    seen.push(u);
    if (u === u2) return resp402(ch);
    if (u === u2 + "-preview") return new Response(JSON.stringify({ preview: {} }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response("nope", { status: 500 });
  };
  f.calls = seen;
  const r = await lifecycleAuditTool.run({ url: u2 }, { fetch: f });
  assert.ok(seen.includes("https://seller.example.com/x402/other-slug-preview"), "preview variant derived from trailing segment");
  assert.equal(check(r, "preview_no_leak").ok, true);
});

test("cache: same url within 5 min served from cache without refetch", async () => {
  fresh();
  const f = makeFetch();
  const r1 = await lifecycleAuditTool.run({ url: URL }, { fetch: f });
  assert.equal(r1.cached, undefined);
  const n = f.calls.length;
  const r2 = await lifecycleAuditTool.run({ url: URL }, { fetch: f });
  assert.equal(r2.ok, true);
  assert.equal(r2.cached, true);
  assert.equal(r2.result.verdict, r1.result.verdict);
  assert.equal(f.calls.length, n, "no extra fetches on cache hit");
  // different url not served from cache
  const r3 = await lifecycleAuditTool.run({ url: "https://other.example.com/api/x402/tool" }, { fetch: f });
  assert.equal(r3.cached, undefined);
  // stale entry refetches
  _setCache({ at: Date.now(), byUrl: new Map([[URL, { at: Date.now() - 6 * 60 * 1000, result: r1.result }]]) });
  const f2 = makeFetch();
  const r4 = await lifecycleAuditTool.run({ url: URL }, { fetch: f2 });
  assert.equal(r4.cached, undefined);
  assert.ok(f2.calls.length > 0);
  fresh();
});

test("output example matches output schema", async () => {
  const s = lifecycleAuditTool.outputSchema;
  const ex = lifecycleAuditTool.outputExample;
  for (const k of s.required) assert.ok(k in ex, `example has ${k}`);
  assert.equal(typeof ex.passed, "number");
  assert.ok(Array.isArray(ex.checks) && ex.checks.every((c) => "id" in c && "ok" in c && "detail" in c));
  assert.ok(["sound", "partial", "risky"].includes(ex.verdict));
});
