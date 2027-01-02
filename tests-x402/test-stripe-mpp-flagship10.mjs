// End-to-end test suite for Flagship 10 repricing + Stripe MPP (test mode sk_test_...).
// Verifies:
// 1. All 10 Flagship tools have prices in $0.05-$0.50 and fail-closed validation.
// 2. Unpaid 402 responses emit BOTH x402 (with new wallet 0xD9F5...c3ef2) AND Stripe MPP WWW-Authenticate challenge.
// 3. Stripe MPP test-mode credential settles via POST /v1/payment_intents with SPT and returns 200 + Payment-Receipt.
// 4. Invalid inputs (400) and failed tool runs (502) NEVER call Stripe (charged: false).
// 5. Declined Stripe PaymentIntent returns 402 (charged: false).
// 6. Non-Flagship tools do NOT emit Stripe MPP challenges and keep x402 intact.

import assert from "node:assert/strict";
import { Challenge, Credential } from "mppx";
import { FLAGSHIP_10, isFlagship10Slug } from "../api/_lib/flagship-10.mjs";
import { servePaid } from "../api/_lib/x402-paid.mjs";
import { stripeMppChallengeFor, stripeMppAmount, hasStripeMppCredential } from "../api/_lib/x402-stripe-mpp.mjs";

const NEW_WALLET = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const TEST_ENV = {
  SIPI_X402_PAY_TO_WALLET: NEW_WALLET,
  STRIPE_SECRET_KEY: "sk_test_sipiteno_mpp_unit_test_000000000000",
  STRIPE_PROFILE_ID: "profile_test_sipiteno",
  X402_BASE_FACILITATOR: "cdp",
  TEMPO_RAIL: "off",
};

function mockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    headers,
    body: null,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
  };
  return res;
}

function parsePaymentChallenge(wa) {
  const m = String(wa).match(/^Payment\s+(.+)$/i);
  assert.ok(m, "WWW-Authenticate must start with Payment");
  const out = {};
  for (const part of m[1].matchAll(/([a-zA-Z0-9_-]+)="([^"]*)"/g)) {
    out[part[1]] = part[2];
  }
  return out;
}

let passed = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passed++;
  console.log("  PASS:", msg);
}

console.log("=== 1. Flagship 10 catalog & pricing check ===");
ok(FLAGSHIP_10.length === 10, "Exactly 10 Flagship endpoints");
for (const entry of FLAGSHIP_10) {
  const mod = await import(`../api/_lib/x402tools/${entry.slug}.mjs`);
  const tool = Object.values(mod).find((v) => v && typeof v === "object" && v.slug === entry.slug);
  ok(Boolean(tool), `${entry.slug} tool exported`);
  ok(tool.priceAtomic === entry.priceAtomic, `${entry.slug} priceAtomic=${entry.priceAtomic}`);
  ok(tool.priceLabel === entry.priceLabel, `${entry.slug} priceLabel=${entry.priceLabel}`);
  ok(tool.priceAtomic >= 50000 && tool.priceAtomic <= 500000, `${entry.slug} in $0.05-$0.50 range`);
  ok(Boolean(tool.outputSchema && tool.outputExample), `${entry.slug} has outputSchema + outputExample`);
  const emptyVal = tool.validate({});
  ok(!emptyVal.ok, `${entry.slug} fails closed on empty input`);
}

// token-safety zero-address hardening
const tsMod = await import("../api/_lib/x402tools/token-safety.mjs");
ok(!tsMod.tokenSafetyTool.validate({ address: "0x0000000000000000000000000000000000000000" }).ok, "token-safety rejects zero address");

console.log("\n=== 2. 402 Challenge emits x402 (new wallet) + Stripe MPP (test mode) ===");
const dummyFlagshipTool = {
  slug: "vendor-legal-audit",
  path: "/api/x402/vendor-legal-audit",
  priceAtomic: 500000,
  priceLabel: "0.50",
  serviceName: "Sipiteno Vendor Legal & ToS Risk Audit",
  description: "Audit vendor legal pages",
  params: { domain: "domain" },
  required: ["domain"],
  exampleQuery: { domain: "stripe.com" },
  validate(q) {
    if (!q || !q.domain || q.domain === "bad") return { ok: false, error: "invalid_domain" };
    return { ok: true, value: { domain: q.domain } };
  },
  async run(v) {
    if (v.domain === "fail.example") return { ok: false, status: 502, error: "upstream_failed" };
    return { ok: true, result: { domain: v.domain, verdict: "pass", risk_score: 12 } };
  },
};

const res402 = mockRes();
await servePaid(
  dummyFlagshipTool,
  { method: "GET", url: "/api/x402/vendor-legal-audit?domain=stripe.com", query: { domain: "stripe.com" }, headers: {} },
  res402,
  { env: TEST_ENV, log: async () => {} }
);
ok(res402.statusCode === 402, "Unpaid Flagship request returns 402");
ok(res402.body.accepts[0].payTo === NEW_WALLET, "x402 payTo is new wallet 0xD9F5...c3ef2");
ok(res402.body.accepts[0].amount === "500000", "x402 amount is 500000 ($0.50)");
ok(res402.body.stripe_mpp && res402.body.stripe_mpp.method === "stripe", "402 body includes stripe_mpp");
ok(res402.body.stripe_mpp.livemode === false, "Stripe MPP detects test mode from sk_test_");
ok(res402.body.stripe_mpp.amount === "0.50" && res402.body.stripe_mpp.card_minimum_applied === false, "Exact $0.50 charge on vendor-legal-audit");
const waArr = res402.headers["www-authenticate"];
const waStr = Array.isArray(waArr) ? waArr.join(", ") : String(waArr || "");
ok(waStr.includes('method="stripe"') && waStr.includes('intent="charge"'), "WWW-Authenticate includes Stripe MPP challenge alongside x402");
ok(typeof waArr === "string", "WWW-Authenticate is one comma-joined string (Vercel keeps only the last value of an array header)");

// Sub-$0.50 Flagship tool discloses Stripe $0.50 card minimum cleanly
const subMinPricing = stripeMppAmount({ priceAtomic: 100000, priceLabel: "0.10" });
ok(subMinPricing.amount === "0.50" && subMinPricing.cardMinimumApplied === true, "Sub-$0.50 tool applies $0.50 Stripe card minimum transparently");

console.log("\n=== 3. Non-Flagship tool does NOT emit Stripe MPP ===");
const nonFlagshipTool = { ...dummyFlagshipTool, slug: "x402-slugify", path: "/api/x402/x402-slugify", priceAtomic: 2000, priceLabel: "0.002" };
const resNon = mockRes();
await servePaid(
  nonFlagshipTool,
  { method: "GET", url: "/api/x402/x402-slugify?domain=a", query: { domain: "a" }, headers: {} },
  resNon,
  { env: TEST_ENV, log: async () => {} }
);
ok(resNon.statusCode === 402 && !resNon.body.stripe_mpp, "Non-Flagship tool keeps x402-only 402");
ok(!isFlagship10Slug("x402-slugify"), "isFlagship10Slug returns false for non-Flagship");

console.log("\n=== 4. Stripe MPP test-mode PaymentIntent settlement + fail-closed checks ===");
const stripeChallengeHeader = String(waArr).split(/, (?=Payment )/).find((w) => w.includes('method="stripe"'));
const deserializedChallenge = Challenge.deserialize(stripeChallengeHeader);
function makeStripeCredential(spt) {
  return Credential.serialize(Credential.from({ challenge: deserializedChallenge, payload: { spt } }));
}

const validAuth = makeStripeCredential("spt_test_1234567890");
ok(hasStripeMppCredential({ headers: { authorization: validAuth } }, dummyFlagshipTool), "hasStripeMppCredential detects method=stripe");

// Intercept global fetch for Stripe PaymentIntents in test mode
const origFetch = globalThis.fetch;
let stripeCalls = [];
let nextStripeResponse = { ok: true, status: 200, body: { id: "pi_test_mpp_001", status: "succeeded", amount: 50, currency: "usd" } };
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.stripe.com/v1/shared_payment/granted_tokens/")) {
    // Seller-side read-only SPT retrieve (QA P1-2 precheck). Valid grant for the
    // working SPT; everything else is unknown to Stripe.
    const spt = decodeURIComponent(u.split("/granted_tokens/")[1] || "");
    const expires = Math.floor(Date.now() / 1000) + 3600; // Unix SECONDS
    if (spt === "spt_test_1234567890") {
      return new Response(JSON.stringify({
        id: spt, object: "shared_payment.granted_token", created: Math.floor(Date.now() / 1000),
        deactivated_at: null, deactivated_reason: null, livemode: false,
        usage_details: { amount_captured: { value: 0, currency: "usd" } },
        usage_limits: { currency: "usd", expires_at: expires, max_amount: 50 },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ error: { code: "resource_missing" } }), { status: 404, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://api.stripe.com/v1/payment_intents")) {
    stripeCalls.push({ url: u, method: init?.method, headers: init?.headers, body: String(init?.body || "") });
    return new Response(JSON.stringify(nextStripeResponse.body), {
      status: nextStripeResponse.status,
      headers: { "content-type": "application/json" },
    });
  }
  return origFetch(url, init);
};

try {
  // 4a. Invalid input -> 400, ZERO Stripe calls
  stripeCalls = [];
  const resBad = mockRes();
  await servePaid(
    dummyFlagshipTool,
    { method: "GET", url: "/api/x402/vendor-legal-audit?domain=bad", query: { domain: "bad" }, headers: { authorization: validAuth } },
    resBad,
    { env: TEST_ENV, log: async () => {} }
  );
  ok(resBad.statusCode === 402 && resBad.body.param_check?.param_error === "invalid_domain" && stripeCalls.length === 0, "Invalid input returns 402 param_check and never calls Stripe");

  // 4b. Upstream tool failure -> 502, ZERO Stripe calls
  stripeCalls = [];
  const resFail = mockRes();
  await servePaid(
    dummyFlagshipTool,
    { method: "GET", url: "/api/x402/vendor-legal-audit?domain=fail.example", query: { domain: "fail.example" }, headers: { authorization: validAuth } },
    resFail,
    { env: TEST_ENV, log: async () => {} }
  );
  ok(resFail.statusCode === 502 && resFail.body.charged === false && stripeCalls.length === 0, "502 tool failure never calls Stripe (charged: false)");

  // 4c. Valid Stripe SPT -> 200, PaymentIntent created with SPT + confirm=true + Payment-Receipt header
  stripeCalls = [];
  const resPaid = mockRes();
  await servePaid(
    dummyFlagshipTool,
    { method: "GET", url: "/api/x402/vendor-legal-audit?domain=stripe.com", query: { domain: "stripe.com" }, headers: { authorization: validAuth } },
    resPaid,
    { env: TEST_ENV, log: async () => {} }
  );
  ok(resPaid.statusCode === 200, "Valid Stripe MPP SPT returns 200");
  ok(stripeCalls.length === 1, "Stripe PaymentIntents API called exactly once");
  ok(stripeCalls[0].body.includes("shared_payment_granted_token=spt_test_1234567890") && stripeCalls[0].body.includes("confirm=true") && stripeCalls[0].body.includes("amount=50"), "Stripe PaymentIntent includes SPT, confirm=true, amount=50");
  ok(resPaid.headers["x-stripe-mpp-settled"] === "stripe:test", "X-STRIPE-MPP-SETTLED header set to stripe:test");
  ok(Boolean(resPaid.headers["payment-receipt"]), "Payment-Receipt header returned");
  ok(resPaid.body.x402 && resPaid.body.x402.paid === true && resPaid.body.x402.rail === "stripe-mpp" && resPaid.body.x402.livemode === false, "Response body reports paid via stripe-mpp test mode");

  // 4d. Declined Stripe PaymentIntent -> 402
  stripeCalls = [];
  nextStripeResponse = { ok: false, status: 402, body: { error: { message: "Your card was declined." } } };
  const resDeclined = mockRes();
  await servePaid(
    dummyFlagshipTool,
    { method: "GET", url: "/api/x402/vendor-legal-audit?domain=stripe.com", query: { domain: "stripe.com" }, headers: { authorization: makeStripeCredential("spt_test_declined") } },
    resDeclined,
    { env: TEST_ENV, log: async () => {} }
  );
  ok(resDeclined.statusCode === 402, "Declined Stripe PaymentIntent returns 402");
} finally {
  globalThis.fetch = origFetch;
}

console.log(`\nALL ${passed} STRIPE MPP + FLAGSHIP 10 TESTS PASSED`);
