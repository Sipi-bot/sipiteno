// All-Tools Credits Pack ($49 / 5,000 calls): checkout, webhook, Payment Link, claim, balance, all-route enforcement, fail-closed.
// Run: node tests-x402/test-credits-pack-5000.mjs
import checkout from "../api/billing/checkout.mjs";
import webhook from "../api/billing/webhook.mjs";
import claim from "../api/billing/claim.mjs";
import balance from "../api/key/balance.mjs";
import handler from "../api/x402/[tool].mjs";
import { createMemoryBillingStore } from "../api/_lib/billing-store.mjs";
import { hashApiKey } from "../api/_lib/billing-keys.mjs";
import { signStripePayload } from "../api/_lib/stripe-billing.mjs";
import {
  PREPAID_PACKS,
  CREDITS_49_PRICE_FALLBACK,
  CREDITS_49_PAYMENT_LINK,
  CREDITS_49_PAYMENT_LINK_ID,
  prepaidPackById,
  prepaidPackFromStripeSession,
  isPrepaidRecord,
  isCallBalancePrepaidRecord,
} from "../api/_lib/billing-config.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
  };
}

const ENV = {
  SIPI_X402_PAY_TO_WALLET: PAYTO,
  STRIPE_SECRET_KEY: "sk_test_credits_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_test_credits_dummy",
  STRIPE_PRICE_STARTER: "price_starter_test",
  STRIPE_PRICE_PRO: "price_pro_test",
};

// 1. Config & aliases
ok(prepaidPackById("credits_49")?.id === "credits_49", "prepaidPackById recognizes credits_49");
ok(prepaidPackById("credits-5000")?.id === "credits_49", "prepaidPackById recognizes credits-5000 alias");
ok(PREPAID_PACKS.credits_49.price_usd === 49 && PREPAID_PACKS.credits_49.calls === 5000, "credits_49 is $49 for 5,000 calls");
ok(CREDITS_49_PAYMENT_LINK.startsWith("https://buy.stripe.com/"), "credits_49 has live Stripe Payment Link");
ok(prepaidPackFromStripeSession({ payment_link: CREDITS_49_PAYMENT_LINK_ID })?.id === "credits_49", "payment_link id maps to credits_49 even without metadata");

// 2. Checkout uses fallback price id without env var
let postedBody = "";
const fakeStripeFetch = async (u, o = {}) => {
  const url = String(u);
  if (url.includes("/v1/checkout/sessions") && (o.method || "GET") === "POST") {
    postedBody = String(o.body || "");
    return new Response(JSON.stringify({ id: "cs_credits_49_test", url: "https://checkout.stripe.com/c/pay/cs_credits_49_test" }), { status: 200 });
  }
  if (url.includes("/v1/checkout/sessions/cs_credits_49_test")) {
    return new Response(JSON.stringify({
      id: "cs_credits_49_test",
      mode: "payment",
      status: "complete",
      payment_status: "paid",
      customer: "cus_credits_test",
      metadata: { plan: "credits_49", plan_type: "prepaid_calls" },
    }), { status: 200 });
  }
  if (url.includes("/v1/checkout/sessions/cs_plink_credits_test")) {
    return new Response(JSON.stringify({
      id: "cs_plink_credits_test",
      mode: "payment",
      status: "complete",
      payment_status: "paid",
      customer: "cus_plink_test",
      payment_link: CREDITS_49_PAYMENT_LINK_ID,
      metadata: {},
    }), { status: 200 });
  }
  return new Response("not found", { status: 404 });
};

{
  const res = mkRes();
  await checkout({ method: "POST", query: { plan: "credits_49" }, headers: { accept: "application/json" } }, res, { env: ENV, fetch: fakeStripeFetch });
  ok(res.code === 200 && res.body?.plan === "credits_49" && res.body?.url, "checkout plan=credits_49 creates one-time session");
  ok(postedBody.includes(CREDITS_49_PRICE_FALLBACK), "checkout uses live credits_49 fallback price id");
  ok(postedBody.includes("mode=payment"), "checkout uses mode=payment");
}

// 3. Webhook + Claim flow
const store = createMemoryBillingStore();
{
  const payload = JSON.stringify({
    id: "evt_credits_49_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_credits_49_test",
        mode: "payment",
        payment_status: "paid",
        customer: "cus_credits_test",
        metadata: { plan: "credits_49", plan_type: "prepaid_calls" },
      },
    },
  });
  const res = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": signStripePayload(payload, ENV.STRIPE_WEBHOOK_SECRET) } },
    res,
    { env: ENV, billingStore: store, rawBody: payload }
  );
  ok(res.code === 200 && res.body?.prepaid === true, "webhook checkout.session.completed provisions credits_49");
}

let apiKey = "";
{
  const res = mkRes();
  await claim({ method: "GET", query: { session_id: "cs_credits_49_test" }, headers: {} }, res, { env: ENV, billingStore: store, fetch: fakeStripeFetch });
  ok(res.code === 200 && res.body?.shown === true && typeof res.body?.api_key === "string" && res.body.api_key.startsWith("sipi_"), "claim reveals sipi_ key once");
  ok(res.body?.plan_type === "prepaid_calls" && res.body?.calls_limit === 5000 && res.body?.calls_remaining === 5000, "claim reports 5,000 calls balance");
  apiKey = res.body.api_key;
}
{
  const res = mkRes();
  await claim({ method: "GET", query: { session_id: "cs_credits_49_test" }, headers: {} }, res, { env: ENV, billingStore: store, fetch: fakeStripeFetch });
  ok(res.code === 200 && res.body?.shown === false && !res.body?.api_key, "second claim does not re-reveal plaintext key");
}

// 4. Payment Link fulfilment (without metadata.plan, matched via payment_link id)
{
  const res = mkRes();
  await claim({ method: "GET", query: { session_id: "cs_plink_credits_test" }, headers: {} }, res, { env: ENV, billingStore: store, fetch: fakeStripeFetch });
  ok(res.code === 200 && res.body?.shown === true && res.body?.plan === "credits_49" && res.body?.calls_remaining === 5000, "Payment Link checkout without metadata.plan provisions credits_49 via payment_link id");
}

// 5. Key works on BOTH compliance AND non-compliance routes!
const recBefore = await store.getByHash(hashApiKey(apiKey));
ok(isPrepaidRecord(recBefore) && isCallBalancePrepaidRecord(recBefore), "record recognized as prepaid call-balance key");
ok(recBefore.quota_limit === 5000 && recBefore.quota_remaining === 5000, "stored with 5000 quota_remaining");

{
  // Non-compliance route: x402-uuid-gen (pure local deterministic/random, no network needed)
  const res = mkRes();
  await handler(
    { method: "GET", url: "/api/x402/x402-uuid-gen", query: { tool: "x402-uuid-gen" }, headers: { "x-api-key": apiKey } },
    res,
    { env: ENV, billingStore: store }
  );
  ok(res.code === 200 && res.body?.x402?.paid === true && res.body?.x402?.rail === "prepaid_calls", "credits_49 key serves non-compliance route (x402-uuid-gen)");
  ok(res.h["x-calls-remaining"] === "4999" && res.body?.x402?.calls_remaining === 4999, "deducts exactly 1 call (4999 remaining)");
}

{
  // Compliance route: iban-check
  const res = mkRes();
  await handler(
    { method: "GET", url: "/api/x402/iban-check?iban=DE89370400440532013000", query: { tool: "iban-check", iban: "DE89370400440532013000" }, headers: { authorization: "Bearer " + apiKey } },
    res,
    { env: ENV, billingStore: store }
  );
  ok(res.code === 200 && res.body?.x402?.rail === "prepaid_calls" && res.body?.x402?.calls_remaining === 4998, "credits_49 key also serves compliance route (iban-check) via Bearer auth (4998 remaining)");
}

{
  // Bad input on iban-check -> 400 and 0 calls deducted
  const res = mkRes();
  await handler(
    { method: "GET", url: "/api/x402/iban-check", query: { tool: "iban-check" }, headers: { "x-api-key": apiKey } },
    res,
    { env: ENV, billingStore: store }
  );
  const afterBad = await store.getByHash(hashApiKey(apiKey));
  ok(res.code === 400 && afterBad.quota_remaining === 4998, "invalid input returns 400 with 0 calls deducted (stays 4998)");
}

// 6. Balance endpoint
{
  const res = mkRes();
  await balance({ method: "GET", headers: { "x-api-key": apiKey } }, res, { env: ENV, billingStore: store });
  ok(res.code === 200 && res.body?.calls_remaining === 4998 && res.body?.calls_limit === 5000 && res.body?.plan_type === "prepaid_calls", "balance endpoint returns calls_remaining=4998 and calls_limit=5000");
  ok(res.body?.topup?.payment_link_credits_49 === CREDITS_49_PAYMENT_LINK, "balance topup hint includes credits_49 Payment Link");
}

// 7. Exhausted key -> 402 insufficient_calls, charged: false
{
  const rec = await store.getByHash(hashApiKey(apiKey));
  await store.upsertKey({ ...rec, quota_remaining: 0 });
  const res = mkRes();
  await handler(
    { method: "GET", url: "/api/x402/x402-uuid-gen", query: { tool: "x402-uuid-gen" }, headers: { "x-api-key": apiKey } },
    res,
    { env: ENV, billingStore: store }
  );
  ok(res.code === 402 && res.body?.error === "insufficient_calls" && res.body?.charged === false, "exhausted key returns 402 insufficient_calls with charged:false");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails > 0) process.exit(1);
