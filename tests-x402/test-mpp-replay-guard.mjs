// MPP replay/rate-limit guard + XRPL replay-store tests (PR #169 QA round 2).
// Runs against the REAL x402-paid.mjs / x402-store-check.mjs / x402-tempo.mjs /
// x402-stripe-mpp.mjs modules; only the network (Stripe, XRPL RPC, upstream
// tools) is mocked. Run: node tests-x402/test-mpp-replay-guard.mjs
import assert from "node:assert/strict";
import { createMemoryBillingStore } from "../api/_lib/billing-store.mjs";
import { mppGuardTestReset, reserveMppChallenge, claimXrplTx } from "../api/_lib/mpp-guard.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
for (const k of Object.keys(process.env)) {
  if (/^(SOS_|CDP_|SIPI_|X402_|TEMPO_|MPP_|AGENTMAIL_|DATABASE_|POSTGRES|NEON|STRIPE|XRPL|KV_|UPSTASH)/.test(k) || /RECEIPT|SIGNING|PRIVATE_KEY/.test(k)) delete process.env[k];
}
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
process.env.TEMPO_RAIL = "on";
process.env.STRIPE_SECRET_KEY = "sk_test_placeholder_sipiteno";
process.env.STRIPE_PROFILE_ID = "profile_test_sipiteno";
// QA r3 (P2-2): XRPL no longer falls back to Stripe secrets; the XRPL sections
// below need a dedicated binding secret (Stripe-only stays XRPL-off by design).
process.env.XRPL_BINDING_SECRET = "test-xrpl-binding-secret-replay-guard";

const keepAlive = setInterval(() => {}, 1000); // keep AbortSignal timers alive
let pass = 0, fail = 0;
function ok(c, m, extra) {
  if (c) { pass++; console.log("PASS " + m); }
  else { fail++; console.log("FAIL " + m + (extra !== undefined ? " :: " + JSON.stringify(extra).slice(0, 300) : "")); }
}

function mkRes() {
  const h = {};
  return {
    code: 0, h, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { h[String(k).toLowerCase()] = v; },
  };
}

// ---------------- Stripe MPP (servePaid, real modules) ----------------
const { servePaid } = await import("../api/_lib/x402-paid.mjs");
const { vendorLegalAuditTool } = await import("../api/_lib/x402tools/vendor-legal-audit.mjs");
const { Challenge, Credential } = await import("mppx");

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600; // Unix SECONDS
const grantedToken = (over = {}) => ({
  id: "spt_ok_1",
  object: "shared_payment.granted_token",
  created: Math.floor(Date.now() / 1000),
  deactivated_at: null,
  deactivated_reason: null,
  livemode: false,
  usage_details: { amount_captured: { value: 0, currency: "usd" } },
  usage_limits: { currency: "usd", expires_at: FUTURE_EXP, max_amount: 50 },
  ...over,
});

// Tool with controllable run: slug must be a Flagship 10 slug for the Stripe rail.
let toolRunImpl = async () => ({ ok: true, result: { verdict: "pass" } });
let toolRunInvoked = 0;
const stripeTool = {
  slug: "vendor-legal-audit",
  path: "/api/x402/vendor-legal-audit",
  priceAtomic: 500000,
  priceLabel: "0.50",
  serviceName: "Sipiteno Vendor Legal & ToS Risk Audit",
  description: "test",
  params: { domain: "domain" },
  required: ["domain"],
  exampleQuery: { domain: "stripe.com" },
  method: "GET",
  validate(q) { if (!q || !q.domain) return { ok: false, error: "invalid_domain" }; return { ok: true, value: { domain: q.domain } }; },
  run(v, ctx) { toolRunInvoked++; return toolRunImpl(v, ctx); },
};

let stripePiCalls = 0, retrieveCalls = 0, toolUpstream = 0;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.stripe.com/v1/shared_payment/granted_tokens/")) {
    retrieveCalls++;
    const spt = decodeURIComponent(u.split("/granted_tokens/")[1] || "");
    if (spt === "spt_ok_1") return new Response(JSON.stringify(grantedToken()), { status: 200 });
    if (spt === "spt_retrieve_fail") return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
    if (spt === "spt_deactivated") return new Response(JSON.stringify(grantedToken({ deactivated_at: Math.floor(Date.now() / 1000), deactivated_reason: "consumed" })), { status: 200 });
    if (spt === "spt_expired") return new Response(JSON.stringify(grantedToken({ usage_limits: { currency: "usd", expires_at: Math.floor(Date.now() / 1000) - 60, max_amount: 50 } })), { status: 200 });
    if (spt === "spt_insufficient") return new Response(JSON.stringify(grantedToken({ usage_limits: { currency: "usd", expires_at: FUTURE_EXP, max_amount: 49 } })), { status: 200 });
    if (spt === "spt_wrong_currency") return new Response(JSON.stringify(grantedToken({ usage_limits: { currency: "eur", expires_at: FUTURE_EXP, max_amount: 50 } })), { status: 200 });
    if (spt === "spt_livemode") return new Response(JSON.stringify(grantedToken({ livemode: true })), { status: 200 });
    return new Response(JSON.stringify({ error: { code: "resource_missing" } }), { status: 404 });
  }
  if (u.startsWith("https://api.stripe.com/")) { stripePiCalls++; return new Response(JSON.stringify({ id: "pi_test_1", status: "succeeded", amount: 50, currency: "usd" }), { status: 200 }); }
  if (u.includes("posthog")) return new Response("{}", { status: 200 });
  toolUpstream++;
  return new Response("<html><body>ok</body></html>", { status: 200 });
};

async function stripeChallenge() {
  mppGuardTestReset();
  const r = mkRes();
  await servePaid(stripeTool, { method: "GET", url: stripeTool.path + "?domain=stripe.com", query: { domain: "stripe.com" }, headers: {} }, r, { env: process.env, log: async () => {} });
  const wa = String(r.h["www-authenticate"] || "");
  const part = wa.split(/, (?=Payment )/).find((p) => p.includes('method="stripe"'));
  assert.ok(part, "stripe challenge issued");
  return Challenge.deserialize(part);
}
const ser = (challenge, payload) => Credential.serialize(Credential.from({ challenge, payload }));

async function stripeCall(auth, { billingStore = null, ip = null, freshChallenge = null } = {}) {
  mppGuardTestReset();
  const r = mkRes();
  const headers = { authorization: auth };
  if (ip) headers["x-vercel-forwarded-for"] = ip;
  const deps = { env: process.env, log: async () => {} };
  if (billingStore) deps.billingStore = billingStore;
  if (ip) deps.clientIpHeader = "x-vercel-forwarded-for";
  await servePaid(stripeTool, { method: "GET", url: stripeTool.path + "?domain=stripe.com", query: { domain: "stripe.com" }, headers }, r, deps);
  void freshChallenge;
  return { status: r.code, body: r.body || {}, upstream: toolUpstream, pi: stripePiCalls };
}
function resetCounters() { toolUpstream = 0; stripePiCalls = 0; retrieveCalls = 0; toolRunInvoked = 0; }

// -- forged spt + retrieve failure: zero upstream, zero PaymentIntents
{
  const ch = await stripeChallenge();
  resetCounters();
  const a = await stripeCall(ser(ch, { spt: "spt_forged_unknown" }));
  ok(a.status === 402 && a.upstream === 0 && toolRunInvoked === 0 && retrieveCalls === 1 && a.pi === 0, "forged spt (retrieve 404): 402, 0 upstream fetches, 0 PaymentIntents", a);
  resetCounters();
  const b = await stripeCall(ser(ch, { spt: "spt_retrieve_fail" }));
  ok(b.status === 402 && b.upstream === 0 && b.pi === 0, "spt retrieve failure fails closed: 402, 0 upstream fetches", b);
  resetCounters();
  const c = await stripeCall(ser(ch, { spt: "not-an-spt" }));
  ok(c.status === 402 && c.upstream === 0, "spt without spt_ prefix rejected before calling Stripe", c);
}

// -- token state rejections (Unix-seconds expiry)
for (const [name, spt] of [["deactivated token", "spt_deactivated"], ["expired token (unix seconds)", "spt_expired"], ["insufficient remaining limit", "spt_insufficient"], ["wrong currency token", "spt_wrong_currency"], ["livemode mismatch", "spt_livemode"]]) {
  const ch = await stripeChallenge();
  resetCounters();
  const a = await stripeCall(ser(ch, { spt }));
  ok(a.status === 402 && a.upstream === 0 && a.pi === 0, name + " rejected: 402, 0 upstream, 0 PaymentIntents", a);
}

// -- valid SPT with Unix-seconds expiry succeeds and settles once
{
  const ch = await stripeChallenge();
  resetCounters();
  const a = await stripeCall(ser(ch, { spt: "spt_ok_1" }));
  ok(a.status === 200 && a.pi === 1 && toolRunInvoked === 1 && a.body.x402 && a.body.x402.paid === true, "valid SPT (unix-seconds expiry): 200, tool ran once, exactly one PaymentIntent", { status: a.status, pi: a.pi, runs: toolRunInvoked });
}

// -- round 3 P2.4: MPP fails closed when the replay store is down
{
  const downStores = [
    ["throwing store", () => ({ rememberEvent: async () => { throw new Error("store down"); }, forgetEvent: async () => {} })],
    ["hanging store", () => ({ rememberEvent: () => new Promise(() => {}), forgetEvent: async () => {} })],
  ];
  for (const [name, make] of downStores) {
    const ch = await stripeChallenge();
    resetCounters();
    const auth = ser(ch, { spt: "spt_ok_1" });
    const a = await stripeCall(auth, { billingStore: make() });
    ok(a.status === 503 && a.body.charged === false && a.body.error === "billing_store_unavailable" && toolRunInvoked === 0 && a.pi === 0,
      "Stripe MPP " + name + ": 503 charged:false, tool not run, no PaymentIntent", a);
    resetCounters();
    const retry = await stripeCall(auth, { billingStore: createMemoryBillingStore() });
    ok(retry.status === 200 && toolRunInvoked === 1 && retry.pi === 1, "Stripe MPP retry after " + name + " recovers: 200", retry);
  }

  const callWithEnv = async (e, auth, billingStore = null, tl = stripeTool, query = { domain: "stripe.com" }) => {
    mppGuardTestReset();
    const r = mkRes();
    const deps = { env: e, log: async () => {} };
    if (billingStore) deps.billingStore = billingStore;
    await servePaid(tl, { method: "GET", url: tl.path + "?" + new URLSearchParams(query), query, headers: { authorization: auth } }, r, deps);
    return { status: r.code, body: r.body || {} };
  };
  {
    const ch = await stripeChallenge();
    resetCounters();
    const a = await callWithEnv({ ...process.env, VERCEL_ENV: "production" }, ser(ch, { spt: "spt_ok_1" }));
    ok(a.status === 503 && a.body.charged === false && toolRunInvoked === 0 && a.status !== 200,
      "Stripe MPP production without a store: 503 charged:false, tool not run", a);
  }

  // -- round 3 P2.2: livemode must be present and match
  const { precheckStripeMppPayment, stripeMppChallengeFor } = await import("../api/_lib/x402-stripe-mpp.mjs");
  for (const live of [false, true]) {
    const key = live ? ["sk", "live", "placeholder", "round3"].join("_") : process.env.STRIPE_SECRET_KEY;
    const e = { ...process.env, STRIPE_SECRET_KEY: key };
    for (const mode of [true, false, undefined]) {
      const c = await stripeMppChallengeFor(stripeTool, { method: "GET", url: stripeTool.path, headers: {} }, e);
      assert.ok(c && c.value, "stripe challenge for livemode test");
      const ch = Challenge.deserialize(c.value);
      const token = grantedToken({ livemode: mode });
      if (mode === undefined) delete token.livemode;
      const req = { method: "GET", url: stripeTool.path, headers: { authorization: ser(ch, { spt: "spt_ok_1" }) } };
      const out = await precheckStripeMppPayment(stripeTool, req, e, { fetch: async (url, init) => {
        assert.equal(init.method, "GET");
        return new Response(JSON.stringify(token), { status: 200 });
      } });
      const should = mode === live;
      ok(Boolean(out && out.ok) === should, "Stripe MPP " + (live ? "live" : "test") + " key with token livemode " + String(mode) + (should ? ": accepted" : ": rejected"), out);
    }
  }
  mppGuardTestReset();
}

// -- rate limiting by IP (forged garbage credentials, no challenge id)
{
  await stripeChallenge();
  const statuses = [];
  for (let i = 0; i < 10; i++) {
    mppGuardTestReset.count = 0;
    // keep failure state across iterations: reset only memory of reservations
    const r = mkRes();
    const ip = "203.0.113." + 7;
    await servePaid(stripeTool, { method: "GET", url: stripeTool.path + "?domain=stripe.com", query: { domain: "stripe.com" }, headers: { authorization: "Payment garbage", "x-vercel-forwarded-for": ip } }, r, { env: process.env, log: async () => {} });
    statuses.push(r.code);
  }
  ok(statuses.filter((s) => s === 402).length === 8 && statuses.slice(8).every((s) => s === 429), "repeated forged attempts rate-limited by IP after 8: " + statuses.join(","), statuses);
  const limited = statuses[statuses.length - 1];
  ok(limited === 429, "rate-limited response is 429");
  mppGuardTestReset();
}

// -- rate limiting by challenge id across DIFFERENT IPs
{
  const ch = await stripeChallenge();
  const auth = ser(ch, { spt: "spt_retrieve_fail" });
  const statuses = [];
  for (let i = 0; i < 5; i++) {
    const r = mkRes();
    await servePaid(stripeTool, { method: "GET", url: stripeTool.path + "?domain=stripe.com", query: { domain: "stripe.com" }, headers: { authorization: auth, "x-vercel-forwarded-for": "198.51.100." + i } }, r, { env: process.env, log: async () => {} });
    statuses.push(r.code);
  }
  ok(statuses.slice(0, 3).every((s) => s === 402) && statuses.slice(3).every((s) => s === 429), "same challenge id from different IPs rate-limited by challenge after 3: " + statuses.join(","), statuses);
  mppGuardTestReset();
}

// -- Stripe MPP: repeated forged SPTs with fresh challenges are limited per IP
{
  const creds = [];
  for (let i = 0; i < 10; i++) creds.push(ser(await stripeChallenge(), { spt: "spt_forged_ip_" + i }));
  const ipStatuses = [];
  resetCounters();
  const before = retrieveCalls;
  for (const auth of creds) {
    const r = mkRes();
    await servePaid(stripeTool, { method: "GET", url: stripeTool.path + "?domain=stripe.com", query: { domain: "stripe.com" }, headers: { authorization: auth, "x-vercel-forwarded-for": "203.0.113.8" } }, r, { env: process.env, log: async () => {} });
    ipStatuses.push(r.code);
  }
  ok(ipStatuses.slice(0, 8).every((x) => x === 402) && ipStatuses.slice(8).every((x) => x === 429) && retrieveCalls - before === 8 && toolRunInvoked === 0,
    "Stripe MPP repeated forged SPTs rate-limited by IP after 8: " + ipStatuses.join(","), ipStatuses);
  mppGuardTestReset();
}

// -- persistent store remembers a burned challenge across a memory reset
{
  const store = createMemoryBillingStore();
  const ch = await stripeChallenge();
  const badAuth = ser(ch, { spt: "spt_deactivated" });
  const a = await stripeCall(badAuth, { billingStore: store });
  ok(a.status === 402, "burn via failed attempt recorded: 402", a.status);
  mppGuardTestReset(); // wipes local memory + breaker
  resetCounters();
  const reuse = await stripeCall(ser(ch, { spt: "spt_ok_1" }), { billingStore: store });
  ok(reuse.status === 402 && reuse.body.error === "payment_challenge_already_used" && reuse.upstream === 0 && reuse.pi === 0, "persistent store remembers burned challenge across memory reset: reuse refused, 0 upstream", reuse);
  // reserve API directly against the store
  mppGuardTestReset();
  const first = await reserveMppChallenge("chal-store-1", process.env, { billingStore: store });
  const second = await reserveMppChallenge("chal-store-1", process.env, { billingStore: store });
  ok(first.reserved === true && second.already === true, "reserveMppChallenge is atomic against the persistent store");
}

// -- reserve-before-work: tool failure releases the reservation so the buyer can retry
{
  const ch = await stripeChallenge();
  const auth = ser(ch, { spt: "spt_ok_1" });
  const store = createMemoryBillingStore();
  toolRunImpl = async () => ({ ok: false, status: 502, error: "upstream_failed" });
  resetCounters();
  const failed = await stripeCall(auth, { billingStore: store });
  ok(failed.status === 502 && failed.body.charged === false && failed.pi === 0, "tool failure: 502 charged:false, no PaymentIntent", failed);
  toolRunImpl = async () => ({ ok: true, result: { verdict: "pass" } });
  resetCounters();
  const retried = await stripeCall(auth, { billingStore: store });
  ok(retried.status === 200 && retried.pi === 1, "reservation released after non-settled tool failure: retry with same credential succeeds", retried);
  toolRunImpl = async () => ({ ok: true, result: { verdict: "pass" } });
  // a settled payment keeps the reservation burned: reuse is refused
  mppGuardTestReset();
  const ch2 = await stripeChallenge();
  const okAuth = ser(ch2, { spt: "spt_ok_1" });
  const store2 = createMemoryBillingStore();
  resetCounters();
  const paid = await stripeCall(okAuth, { billingStore: store2 });
  ok(paid.status === 200, "valid payment settles", paid.status);
  resetCounters();
  const replay = await stripeCall(okAuth, { billingStore: store2 });
  ok(replay.status === 402 && replay.upstream === 0 && replay.pi === 0, "challenge id single-use after successful settle: replay refused, 0 upstream", replay);
}

// ---------------- XRPL (servePaid, real verifyXrplPayment) ----------------
const XRPL_HASH_A = "a".repeat(64);
const XRPL_HASH_B = "b".repeat(64);
const XRPL_HASH_C = "c".repeat(64);
const xrplTool = {
  slug: "x402-meeting-cost",
  path: "/api/x402/x402-meeting-cost",
  serviceName: "Sipiteno Meeting Cost",
  description: "test tool",
  tags: ["t"],
  priceAtomic: 2000,
  priceLabel: "0.002",
  params: [], required: [], exampleQuery: {},
  outputSchema: {},
  method: "GET",
  validate: () => ({ ok: true, value: {} }),
  run: async () => ({ ok: true, result: { verdict: "ok" } }),
};
let xrplRunCount = 0;
let xrplRunImpl = async () => { xrplRunCount++; return { ok: true, result: { verdict: "ok" } }; };
xrplTool.run = async (v) => xrplRunImpl(v);
const utf8Hex = (s) => Buffer.from(String(s), "utf-8").toString("hex").toUpperCase();
// P1-1 fixtures: every XRPL redemption needs a nonce + private redemption
// secret from a fresh ?rail=xrpl 402.
let xrplExtra = null;
async function xrplChallenge() {
  mppGuardTestReset();
  const r = mkRes();
  await servePaid(xrplTool, { method: "GET", url: xrplTool.path + "?rail=xrpl", query: { rail: "xrpl" }, headers: {} }, r, { env: process.env, fetch: globalThis.fetch });
  const x = (r.body.accepts || []).find((a) => a.scheme === "xrpl-payment");
  assert.ok(x && x.extra && x.extra.nonce && x.extra.redemption_secret, "xrpl challenge issues a nonce + secret");
  xrplExtra = x.extra;
  return x.extra;
}
const rpcResult = () => ({
  validated: true, TransactionType: "Payment",
  Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
  Destination: "rD4t4buhHhJmVk6kyrerAwqTQbArH7SFJ6",
  Flags: 0,
  Amount: "800",
  meta: { TransactionResult: "tesSUCCESS", delivered_amount: "800" },
  Memos: [{ Memo: { MemoType: utf8Hex("sipiteno"), MemoData: utf8Hex(xrplTool.slug + ":" + (xrplExtra ? xrplExtra.nonce : "missing")) } }],
});
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://xrplcluster.com") || u.includes("xrpl")) {
    return new Response(JSON.stringify({ result: rpcResult() }), { status: 200 });
  }
  if (u.includes("posthog")) return new Response("{}", { status: 200 });
  return new Response("{}", { status: 404 });
};

async function xrplCall(hash, { billingStore = null, secret = null } = {}) {
  const r = mkRes();
  const deps = { env: process.env, log: async () => {} };
  if (billingStore) deps.billingStore = billingStore;
  const headers = { "x-rppl-tx": hash };
  if (secret) headers["x-rppl-secret"] = secret;
  await servePaid(xrplTool, { method: "GET", url: xrplTool.path, query: {}, headers }, r, deps);
  return { status: r.code, body: r.body || {} };
}

// -- sequential replay + case-insensitivity
{
  await xrplChallenge();
  const secret = xrplExtra.redemption_secret;
  const store = createMemoryBillingStore();
  xrplRunCount = 0;
  const a = await xrplCall(XRPL_HASH_A, { billingStore: store, secret });
  ok(a.status === 200 && xrplRunCount === 1, "XRPL first claim delivers", { status: a.status, runs: xrplRunCount });
  const b = await xrplCall(XRPL_HASH_A, { billingStore: store, secret });
  ok(b.status === 409 && b.body.error === "transaction_already_used" && xrplRunCount === 1, "XRPL same tx rejected with transaction_already_used, no second delivery", b);
  const c = await xrplCall(XRPL_HASH_A.toUpperCase(), { billingStore: store, secret });
  ok(c.status === 409 && xrplRunCount === 1, "XRPL different hex letter case also blocked", c.status);
}

// -- concurrent same tx (different case): exactly one delivery
{
  await xrplChallenge();
  const secret = xrplExtra.redemption_secret;
  const store = createMemoryBillingStore();
  xrplRunCount = 0;
  const [p, q] = await Promise.all([
    xrplCall(XRPL_HASH_B, { billingStore: store, secret }),
    xrplCall(XRPL_HASH_B.toUpperCase(), { billingStore: store, secret }),
  ]);
  const statuses = [p.status, q.status].sort();
  ok(statuses[0] === 200 && statuses[1] === 409 && xrplRunCount === 1, "XRPL concurrent same tx: one delivery, one transaction_already_used", { statuses, runs: xrplRunCount });
}

// -- store unavailable -> 503 charged:true, no delivery
{
  await xrplChallenge();
  const secret = xrplExtra.redemption_secret;
  xrplRunCount = 0;
  const a = await xrplCall(XRPL_HASH_C, { secret }); // no billingStore, no SOS/KV env
  ok(a.status === 503 && a.body.charged === true && a.body.error === "xrpl_replay_store_unavailable" && xrplRunCount === 0, "XRPL store unavailable: 503 charged:true, refused before tool.run()", a);
  ok(/sales@sipiteno\.com/.test(String(a.body.note || "")), "unavailable response names the support contact");
  ok(!/deliver your result manually|redelivery/.test(String(a.body.note || "")), "no manual delivery promise in customer text");
}

// -- store throws -> 503 charged:true
{
  const throwingStore = { kind: "memory", rememberEvent: async () => { throw new Error("boom"); }, forgetEvent: async () => {}, hasEvent: async () => false };
  await xrplChallenge();
  const secret = xrplExtra.redemption_secret;
  xrplRunCount = 0;
  const a = await xrplCall(XRPL_HASH_C, { billingStore: throwingStore, secret });
  ok(a.status === 503 && a.body.charged === true && xrplRunCount === 0, "XRPL store throws: 503 charged:true, no delivery", a);
}

// -- store hangs -> 503 within the guard timeout (no multi-second stalls)
{
  const hangingStore = { kind: "memory", rememberEvent: () => new Promise(() => {}), forgetEvent: async () => {} };
  await xrplChallenge();
  const secret = xrplExtra.redemption_secret;
  xrplRunCount = 0;
  const t0 = Date.now();
  const a = await xrplCall(XRPL_HASH_C, { billingStore: hangingStore, secret });
  const dt = Date.now() - t0;
  ok(a.status === 503 && a.body.charged === true && xrplRunCount === 0 && dt < 10000, "XRPL store hang: 503 within guard timeout (" + dt + "ms)", a);
}

// -- tool failure keeps charged:true (424)
{
  mppGuardTestReset(); // simulate the end of the store outage
  const store = createMemoryBillingStore();
  await xrplChallenge();
  const secret = xrplExtra.redemption_secret;
  xrplRunImpl = async () => { xrplRunCount++; return { ok: false, status: 424, error: "store_unreachable" }; };
  xrplRunCount = 0;
  const a = await xrplCall(XRPL_HASH_C, { billingStore: store, secret });
  ok(a.status === 424 && a.body.charged === true, "XRPL tool failure: 424 charged:true (documented)", a);
  ok(/sales@sipiteno\.com/.test(String(a.body.note || "")) && !/Retry the same request|redelivery/.test(String(a.body.note || "")), "tool-failure text: support contact, no same-tx retry promise");
  xrplRunImpl = async () => { xrplRunCount++; return { ok: true, result: { verdict: "ok" } }; };
}

// -- invalid input does NOT consume the tx claim (claim happens after validation)
{
  const store = createMemoryBillingStore();
  await xrplChallenge();
  const secret = xrplExtra.redemption_secret;
  xrplRunCount = 0;
  xrplTool.validate = () => ({ ok: false, error: "invalid_input" });
  const a = await xrplCall(XRPL_HASH_C, { billingStore: store, secret });
  ok(a.status === 400 && a.body.charged === false, "invalid input: 400 charged:false before claim", a);
  xrplTool.validate = () => ({ ok: true, value: {} });
  xrplRunImpl = async () => { xrplRunCount++; return { ok: true, result: { verdict: "ok" } }; };
  const b = await xrplCall(XRPL_HASH_C, { billingStore: store, secret });
  ok(b.status === 200 && xrplRunCount === 1, "same tx still claimable after the invalid (unclaimed) attempt", b);
}

// -- claimXrplTx unit: case-insensitive, atomic
{
  const store = createMemoryBillingStore();
  const one = await claimXrplTx("AB".padEnd(64, "a").slice(0, 64), process.env, { billingStore: store });
  const two = await claimXrplTx("ab".padEnd(64, "A").slice(0, 64), process.env, { billingStore: store });
  ok(one.claimed === true && two.claimed === false, "claimXrplTx is case-insensitive and atomic");
  const none = await claimXrplTx(XRPL_HASH_A); // no store configured
  ok(none.unavailable === true, "claimXrplTx reports unavailable without a store (no silent memory fallback)");
}

// ---------------- Store Check: invalid Tempo credential, 0 upstream fetches ----------------
{
  const { default: storeCheck } = await import("../api/x402-store-check.mjs");
  const fetches = [];
  globalThis.fetch = async (url) => { fetches.push(String(url)); throw new Error("network disabled: " + url); };
  const r = mkRes();
  await storeCheck(
    { method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", query: { domain: "mudwtr.com" }, headers: { authorization: "Payment garbage-invalid-credential" } },
    r,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO, TEMPO_RAIL: "on" }, fetch: globalThis.fetch, lookup: async () => [{ address: "93.184.216.34", family: 4 }], requestStartedAt: Date.now() }
  );
  ok(r.code === 402 && r.body && r.body.error === "tempo_payment_invalid", "store-check invalid Tempo credential: 402", { status: r.code, error: r.body && r.body.error });
  ok(fetches.length === 0, "store-check invalid Tempo credential: 0 upstream fetches", fetches);
}

// ---------------- MCP forwards the client IP to the per-IP limit ----------------
{
  const mcp = (await import("../api/mcp-x402.mjs")).default;
  const lite = (await import("../api/mcp-lite.mjs")).default;
  const { mppRecordFailure } = await import("../api/_lib/mpp-guard.mjs");
  const { tempoChallengeFor } = await import("../api/_lib/x402-tempo.mjs");
  const { TOOLS } = await import("../api/x402/[tool].mjs");
  const tempo = await tempoChallengeFor(TOOLS["page-read"], { method: "GET", url: TOOLS["page-read"].path, headers: {} }, process.env);
  assert.ok(tempo && tempo.value, "tempo challenge issued");
  const ch = Challenge.deserialize(tempo.value.startsWith("Payment ") ? tempo.value : "Payment " + tempo.value);
  const auth = ser(ch, { type: "hash", hash: "0x" + "0".repeat(64) });
  for (const [label, handler] of [["MCP", mcp], ["mcp-lite", lite]]) {
    mppGuardTestReset();
    const send = async (ip) => {
      const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "page_read", arguments: { url: "https://site.example/article" } } };
      const r = {
        code: 0, body: null,
        status(c) { this.code = c; return this; },
        json(b) { this.body = b; return this; },
        end(b) { if (b && !this.body) { try { this.body = JSON.parse(b); } catch { this.body = b; } } },
        setHeader() {}, writeHead(c) { this.code = c; },
      };
      await handler({ method: "POST", url: "/mcp", query: {}, headers: { "content-type": "application/json", authorization: auth, "x-vercel-forwarded-for": ip }, body }, r,
        { env: process.env, lookup: async () => [{ address: "93.184.216.34", family: 4 }], fetch: async () => new Response("{}", { status: 404 }) });
      return JSON.stringify(r.body);
    };
    for (let i = 0; i < 8; i++) mppRecordFailure({ headers: { "x-vercel-forwarded-for": "203.0.113.20" } }, null);
    const blocked = await send("203.0.113.20");
    const other = await send("203.0.113.21");
    ok(blocked.includes("too_many_failed_payments") && !other.includes("too_many_failed_payments") && /tempo_payment_invalid|payment_challenge_already_used|too_many/.test(other),
      label + ": per-IP limit uses the original client IP", { blocked: blocked.slice(0, 400), other: other.slice(0, 400) });
  }
  mppGuardTestReset();
}

clearInterval(keepAlive);
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
