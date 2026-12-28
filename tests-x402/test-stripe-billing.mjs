// Card-rail billing: Stripe checkout/webhook, sipi_ keys, quota, 402 fallback, 503 without env.
// Run: node tests-x402/test-stripe-billing.mjs
import handler from "../api/x402/[tool].mjs";
import checkout from "../api/billing/checkout.mjs";
import webhook from "../api/billing/webhook.mjs";
import claim from "../api/billing/claim.mjs";
import auditLog from "../api/billing/audit-log.mjs";
import { createMemoryBillingStore } from "../api/_lib/billing-store.mjs";
import { hashApiKey } from "../api/_lib/billing-keys.mjs";
import { signStripePayload, verifyStripeSignature } from "../api/_lib/stripe-billing.mjs";
import { issueOrRenewKey } from "../api/_lib/billing-issue.mjs";
import { CARD_PLANS } from "../api/_lib/billing-config.mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) console.error(`::error::test-stripe-billing.mjs FAIL: ${m}`); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
  };
}

const STRIPE_ENV = {
  SIPI_X402_PAY_TO_WALLET: PAYTO,
  STRIPE_SECRET_KEY: "sk_test_billing_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_test_billing_dummy",
  STRIPE_PRICE_STARTER: "price_starter_test",
  STRIPE_PRICE_PRO: "price_pro_test",
};

function stripeFetch(session = {}) {
  return async (u, o = {}) => {
    const url = String(u);
    if (url.includes("/v1/checkout/sessions") && (o.method || "GET") === "POST") {
      return new Response(JSON.stringify({ id: "cs_test_123", url: "https://checkout.stripe.com/c/pay/cs_test_123", mode: "subscription" }), { status: 200 });
    }
    if (url.includes("/v1/checkout/sessions/cs_test_123")) {
      return new Response(JSON.stringify({
        id: "cs_test_123",
        status: "complete",
        payment_status: "paid",
        customer: "cus_test",
        metadata: { plan: session.plan || "starter" },
        subscription: {
          id: "sub_test_123",
          current_period_start: Math.floor(Date.now() / 1000),
          current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
          metadata: { plan: session.plan || "starter" },
          items: { data: [{ price: { id: session.plan === "pro" ? "price_pro_test" : "price_starter_test" } }] },
        },
      }), { status: 200 });
    }
    if (url.includes("/v1/subscriptions/sub_test_123")) {
      return new Response(JSON.stringify({
        id: "sub_test_123",
        current_period_start: Math.floor(Date.now() / 1000),
        current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
        metadata: { plan: session.plan || "starter" },
        items: { data: [{ price: { id: session.plan === "pro" ? "price_pro_test" : "price_starter_test" } }] },
      }), { status: 200 });
    }
    if (url.includes("facilitator") || url.includes("/platform/v2/x402/")) {
      return new Response(JSON.stringify({ isValid: true, success: true, transaction: "0xtx" }));
    }
    return new Response("{}", { status: 200 });
  };
}

async function callTool(slug, query, { headers = {}, env = { SIPI_X402_PAY_TO_WALLET: PAYTO }, store, method } = {}) {
  const toolMethod = method || (slug === "injection-screen" ? "POST" : "GET");
  const res = mkRes();
  await handler(
    {
      method: toolMethod,
      headers,
      query: toolMethod === "POST" ? { tool: slug } : { tool: slug, ...query },
      body: toolMethod === "POST" ? query : undefined,
    },
    res,
    { fetch: stripeFetch(), env, billingStore: store, lookup: async () => [{ address: "93.184.215.14", family: 4 }] },
  );
  return res;
}

// ---------- discovery counts stay put ----------
ok(PAID.length >= 673, `PAID registry has not shrunk below 673 (got ${PAID.length})`);
ok(toolList().length === PAID.length + 1, `MCP tools = PAID + 1 (got ${toolList().length})`);

// ---------- webhook signature ----------
{
  const raw = '{"id":"evt_1","type":"ping"}';
  const header = signStripePayload(raw, STRIPE_ENV.STRIPE_WEBHOOK_SECRET, 1_700_000_000);
  const good = verifyStripeSignature(raw, header, STRIPE_ENV.STRIPE_WEBHOOK_SECRET, { now: 1_700_000_000 * 1000 });
  ok(good.ok === true, "webhook signature: valid v1 verifies");
  const bad = verifyStripeSignature(raw, header, "whsec_wrong", { now: 1_700_000_000 * 1000 });
  ok(bad.ok === false && bad.error === "invalid_signature", "webhook signature: wrong secret rejected");
  const tampered = verifyStripeSignature(raw + "x", header, STRIPE_ENV.STRIPE_WEBHOOK_SECRET, { now: 1_700_000_000 * 1000 });
  ok(tampered.ok === false, "webhook signature: tampered body rejected");
}

// ---------- 503 without Stripe env ----------
{
  const res = mkRes();
  await checkout({ method: "GET", headers: { accept: "application/json" }, query: { plan: "starter" } }, res, { env: {} });
  ok(res.code === 503 && res.body.error === "billing_not_configured", "checkout without Stripe env -> 503 structured JSON");
  const wh = mkRes();
  await webhook({ method: "POST", headers: {}, query: {} }, wh, { env: {}, rawBody: "{}" });
  ok(wh.code === 503 && wh.body.error === "billing_not_configured", "webhook without Stripe env -> 503 structured JSON");
  const cl = mkRes();
  await claim({ method: "GET", headers: {}, query: { session_id: "cs_test_123" } }, cl, { env: {} });
  ok(cl.code === 503 && cl.body.error === "billing_not_configured", "claim without Stripe env -> 503 structured JSON");
  const unpaid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  ok(unpaid.code === 402 && unpaid.body.x402Version === 2 && !unpaid.body.extensions.card, "paid route without Stripe env stays 402 with no card hint");
}

// ---------- checkout session ----------
{
  const res = mkRes();
  await checkout(
    { method: "GET", headers: { accept: "application/json" }, query: { plan: "pro" } },
    res,
    { env: STRIPE_ENV, fetch: stripeFetch({ plan: "pro" }) },
  );
  ok(res.code === 200 && res.body.url && res.body.plan === "pro", "checkout plan=pro returns session url");
  const bad = mkRes();
  await checkout({ method: "GET", headers: { accept: "application/json" }, query: { plan: "gold" } }, bad, { env: STRIPE_ENV, fetch: stripeFetch() });
  ok(bad.code === 400 && bad.body.error === "invalid_plan", "checkout rejects unknown plan");
}

// ---------- key issue / claim once / revoke ----------
const store = createMemoryBillingStore();
{
  const raw = JSON.stringify({
    id: "evt_checkout_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_123",
        mode: "subscription",
        customer: "cus_test",
        subscription: "sub_test_123",
        metadata: { plan: "starter" },
      },
    },
  });
  const header = signStripePayload(raw, STRIPE_ENV.STRIPE_WEBHOOK_SECRET);
  const res = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": header } },
    res,
    { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: store, rawBody: raw },
  );
  ok(res.code === 200 && res.body.received === true, "webhook checkout.session.completed accepted");
  const rec = await store.getBySubscription("sub_test_123");
  ok(rec && rec.plan === "starter" && rec.quota_remaining === 2500 && rec.status === "active", "checkout issues starter key with 2500 quota");
  ok(rec && rec.key_hash && rec.key_hash.length === 64, "store keeps hashed key, not plaintext");

  const c1 = mkRes();
  await claim({ method: "GET", headers: {}, query: { session_id: "cs_test_123" } }, c1, { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: store });
  ok(c1.code === 200 && c1.body.shown === true && String(c1.body.api_key || "").startsWith("sipi_"), "success claim shows sipi_ key once");
  const issued = c1.body.api_key;
  const c2 = mkRes();
  await claim({ method: "GET", headers: {}, query: { session_id: "cs_test_123" } }, c2, { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: store });
  ok(c2.code === 200 && c2.body.shown === false && !c2.body.api_key, "second claim does not re-show the key");

  const paid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer " + issued },
    env: STRIPE_ENV,
    store,
  });
  ok(paid.code === 200 && paid.body.valid === true && paid.body.x402.rail === "card", "valid sipi_ key serves iban-check without x402 payment");
  ok(paid.h["x-ratelimit-remaining"] === "2499", "X-RateLimit-Remaining decrements quota");
  const after = await store.getByHash(hashApiKey(issued));
  ok(after.quota_remaining === 2499, "quota stored as 2499 after one successful call");

  const dumped = JSON.stringify(store._dump());
  ok(!dumped.includes(issued), "plaintext API key is not retained in the store after claim");

  const invalid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer sipi_thiskeyisnotreal0001" },
    env: STRIPE_ENV,
    store,
  });
  ok(invalid.code === 402 && invalid.body.x402Version === 2, "invalid sipi_ key falls through to 402");

  const noKey = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, { env: STRIPE_ENV, store });
  ok(noKey.code === 402 && noKey.body.extensions && noKey.body.extensions.card && noKey.body.extensions.card.checkout_url, "402 body carries extensions.card hint when Stripe is configured");
  ok(Array.isArray(noKey.body.accepts) && noKey.body.accepts[0].network === "eip155:8453", "x402 accepts stay intact next to the card hint");

  const other = await callTool("fx-rate", { from: "USD", to: "EUR" }, {
    headers: { authorization: "Bearer " + issued },
    env: STRIPE_ENV,
    store,
  });
  ok(other.code === 402, "non-compliance endpoint ignores card key and stays on 402");

  const renewRaw = JSON.stringify({
    id: "evt_invoice_1",
    type: "invoice.paid",
    data: { object: { customer: "cus_test", subscription: "sub_test_123", metadata: { plan: "starter" } } },
  });
  const renewRes = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": signStripePayload(renewRaw, STRIPE_ENV.STRIPE_WEBHOOK_SECRET) } },
    renewRes,
    { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: store, rawBody: renewRaw },
  );
  const renewed = await store.getBySubscription("sub_test_123");
  ok(renewRes.code === 200 && renewed.quota_remaining === 2500, "invoice.paid renews quota");

  const delRaw = JSON.stringify({
    id: "evt_del_1",
    type: "customer.subscription.deleted",
    data: { object: { id: "sub_test_123", object: "subscription" } },
  });
  const delRes = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": signStripePayload(delRaw, STRIPE_ENV.STRIPE_WEBHOOK_SECRET) } },
    delRes,
    { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: store, rawBody: delRaw },
  );
  const revoked = await store.getBySubscription("sub_test_123");
  ok(delRes.code === 200 && revoked.status === "revoked", "customer.subscription.deleted revokes the key");
  const afterRevoke = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer " + issued },
    env: STRIPE_ENV,
    store,
  });
  ok(afterRevoke.code === 402, "revoked key falls through to 402");
}

// ---------- webhook rejects bad signature ----------
{
  const res = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": "t=1,v1=deadbeef" } },
    res,
    { env: STRIPE_ENV, billingStore: createMemoryBillingStore(), rawBody: '{"id":"evt_x"}' },
  );
  ok(res.code === 400, "webhook with bad signature -> 400");
}

// ---------- Pro audit log ----------
{
  const proStore = createMemoryBillingStore();
  const issued = await issueOrRenewKey(proStore, {
    subscription_id: "sub_pro",
    customer_id: "cus_pro",
    plan: CARD_PLANS.pro,
    period_start: new Date().toISOString(),
    period_end: new Date(Date.now() + 86400e3 * 30).toISOString(),
    session_id: "cs_pro",
  });
  const paid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer " + issued.api_key },
    env: STRIPE_ENV,
    store: proStore,
  });
  ok(paid.code === 200 && paid.body.x402.plan === "pro", "Pro key serves compliance call");
  const audit = mkRes();
  await auditLog(
    { method: "GET", headers: { authorization: "Bearer " + issued.api_key }, query: {} },
    audit,
    { env: STRIPE_ENV, billingStore: proStore },
  );
  ok(audit.code === 200 && Array.isArray(audit.body.entries) && audit.body.entries.length >= 1, "Pro audit-log export returns card-rail calls");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
