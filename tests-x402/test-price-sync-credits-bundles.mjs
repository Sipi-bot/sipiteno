// Spec A price sync + Spec D prepaid credits and outcome bundles.
// Run: node tests-x402/test-price-sync-credits-bundles.mjs
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import { verifyReceipt } from "../api/_lib/receipts.mjs";
import handler from "../api/x402/[tool].mjs";
import checkout from "../api/billing/checkout.mjs";
import webhook from "../api/billing/webhook.mjs";
import balance from "../api/key/balance.mjs";
import { createMemoryBillingStore } from "../api/_lib/billing-store.mjs";
import { hashApiKey } from "../api/_lib/billing-keys.mjs";
import { signStripePayload } from "../api/_lib/stripe-billing.mjs";
import { issuePrepaidKey } from "../api/_lib/billing-issue.mjs";
import { PREPAID_PACKS, priceMillicents } from "../api/_lib/billing-config.mjs";
import { bundlePayeeClearanceTool } from "../api/_lib/x402tools/bundle-payee-clearance.mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import { TOOLS } from "../api/x402/[tool].mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
let fails = 0, passes = 0;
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

ok(PAID.length >= 673, `PAID registry has not shrunk below 673 (got ${PAID.length})`);
ok(toolList().length === PAID.length + 1, `MCP tools = PAID + 1 (got ${toolList().length})`);
for (const slug of ["bundle-payee-clearance", "bundle-vendor-onboarding", "bundle-x402-seller-audit", "counterparty-dossier"]) {
  ok(Boolean(TOOLS[slug]), `TOOLS has ${slug}`);
}

const watch = readFileSync("public/x402watch.html", "utf8");
ok(!watch.includes("$19/mo") && !watch.includes("$19/month"), "x402watch has no $19/mo");
ok(!watch.includes("$30/mo") && !watch.includes("$30/month"), "x402watch has no $30/mo");
ok(!watch.includes("$9.50"), "x402watch has no $9.50");
ok(watch.includes("https://buy.stripe.com/28E3cu9t1eZO2065rO0x221"), "x402watch uses canonical $29 Stripe link");
ok(watch.includes("$29/month") || watch.includes("$29/mo"), "x402watch shows $29/month");

const pricingSrc = readFileSync("src/pages/Pricing.tsx", "utf8");
const prerender = readFileSync("scripts/prerender.mjs", "utf8");
// Approved 3-tier pricing page (31 Dec 2026): $29 compliance subscription uses Stripe Checkout.
for (const [name, src] of [["Pricing.tsx", pricingSrc], ["prerender", prerender]]) {
  for (const value of [
    "https://buy.stripe.com/3cI4gy0WvdVKbAG07u0x220",
    "/api/billing/checkout?plan=starter",
    "Agent Compliance Pack",
    "$29",
  ]) ok(src.includes(value), name + " has " + value);
  for (const retired of [
    "https://buy.stripe.com/00wdR8bB9dVK6gmg6s0x21Z",
    "https://buy.stripe.com/28E3cu9t1eZO2065rO0x221",
  ]) ok(!src.includes(retired), name + " does not show retired pricing link " + retired);
}

const llms = readFileSync("llms.txt", "utf8") + readFileSync("public/llms.txt", "utf8");
const openapi = JSON.parse(readFileSync("public/openapi.json", "utf8"));
const wellKnown = JSON.parse(readFileSync("public/.well-known/x402.json", "utf8"));
for (const slug of ["bundle-payee-clearance", "bundle-vendor-onboarding", "bundle-x402-seller-audit", "counterparty-dossier"]) {
  ok(llms.includes(`/api/x402/${slug}`) && llms.includes(`/api/x402/${slug}-preview`), `llms.txt lists ${slug} and its preview`);
  ok(Boolean(openapi.paths[`/api/x402/${slug}`]) && Boolean(openapi.paths[`/api/x402/${slug}-preview`]), `openapi lists ${slug} and its preview`);
  const svc = (wellKnown.services || []).find((s) => String(s.endpoint || "").endsWith(`/api/x402/${slug}`));
  ok(Boolean(svc && String(svc.preview || "").includes(`${slug}-preview`)), `well-known lists ${slug} preview`);
}

ok(priceMillicents({ priceAtomic: 10000 }) === 10, "$0.01 = 10 millicents");
ok(priceMillicents({ priceAtomic: 150000 }) === 150, "$0.15 = 150 millicents");
ok(priceMillicents({ priceAtomic: 1500000 }) === 1500, "$1.50 = 1500 millicents");

const PREPAID_ENV = {
  SIPI_X402_PAY_TO_WALLET: PAYTO,
  STRIPE_SECRET_KEY: "sk_test_prepaid_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_test_prepaid_dummy",
  STRIPE_PRICE_STARTER: "price_starter_test",
  STRIPE_PRICE_PRO: "price_pro_test",
  STRIPE_PRICE_PREPAID_10: "price_prepaid_10_test",
  STRIPE_PRICE_PREPAID_29: "price_prepaid_29_test",
};

{
  const store = createMemoryBillingStore();
  const issued = await issuePrepaidKey(store, { session_id: "cs_prepaid_1", customer_id: "cus_1", pack: PREPAID_PACKS.prepaid_10 });
  ok(issued.ok && issued.created && issued.api_key, "prepaid key issued");
  const again = await issuePrepaidKey(store, { session_id: "cs_prepaid_1", customer_id: "cus_1", pack: PREPAID_PACKS.prepaid_10 });
  ok(again.ok && again.created === false, "prepaid issue is idempotent by session.id");

  const rec = await store.getByHash(hashApiKey(issued.api_key));
  ok(rec.plan_type === "prepaid" && rec.credits_remaining_millicents === 10000, "prepaid $10 pack credits 10000 millicents");

  const res = mkRes();
  await handler(
    { method: "GET", headers: { "x-api-key": issued.api_key }, query: { tool: "iban-check", iban: "GB29NWBK60161331926819" } },
    res,
    { env: PREPAID_ENV, billingStore: store, fetch: async () => new Response("{}", { status: 200 }) },
  );
  ok(res.code === 200 && res.body && res.body.valid === true, "prepaid key pays iban-check");
  ok(!res.body._receipt, "prepaid success omits receipt when RECEIPT_SIGNING_KEY unset");
  const after = await store.getByHash(hashApiKey(issued.api_key));
  ok(after.credits_remaining_millicents === 9995, `iban-check deducted 5 millicents (got ${after.credits_remaining_millicents})`);

  const bal = mkRes();
  await balance({ method: "GET", headers: { authorization: "Bearer " + issued.api_key }, query: {} }, bal, { env: PREPAID_ENV, billingStore: store });
  ok(bal.code === 200 && bal.body.credits_remaining_millicents === 9995, "GET /api/key/balance returns remaining millicents");

  const pem = crypto.generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" });
  const signed = mkRes();
  await handler(
    { method: "GET", headers: { "x-api-key": issued.api_key, "x-sipi-referral": "macaroon-network" }, query: { tool: "iban-check", iban: "GB29NWBK60161331926819" } },
    signed,
    { env: { ...PREPAID_ENV, RECEIPT_SIGNING_KEY: pem }, billingStore: store, fetch: async () => new Response("{}", { status: 200 }) },
  );
  ok(signed.code === 200 && signed.body && signed.body._receipt && signed.body._receipt.rail === "prepaid", "prepaid success attaches a prepaid receipt");
  ok(signed.body._receipt.referrer === "macaroon-network", "prepaid receipt keeps the referral");
  ok(verifyReceipt(signed.body._receipt, { RECEIPT_SIGNING_KEY: pem }).ok === true, "prepaid receipt verifies");
  const afterSigned = await store.getByHash(hashApiKey(issued.api_key));
  ok(afterSigned.credits_remaining_millicents === 9990, `second prepaid call deducted 5 millicents (got ${afterSigned.credits_remaining_millicents})`);

  after.credits_remaining_millicents = 2;
  await store.upsertKey(after);
  const poor = mkRes();
  await handler(
    { method: "GET", headers: { authorization: "Bearer " + issued.api_key }, query: { tool: "iban-check", iban: "GB29NWBK60161331926819" } },
    poor,
    { env: PREPAID_ENV, billingStore: store, fetch: async () => new Response("{}", { status: 200 }) },
  );
  ok(poor.code === 402 && poor.body.error === "insufficient_credits" && poor.body.topup, "insufficient prepaid balance returns 402 with top-up");
}

{
  const store = createMemoryBillingStore();
  const raw = JSON.stringify({
    id: "evt_prepaid_1",
    type: "checkout.session.completed",
    data: { object: { id: "cs_prepaid_wh", mode: "payment", payment_status: "paid", customer: "cus_p", metadata: { plan: "prepaid_10", plan_type: "prepaid" } } },
  });
  const header = signStripePayload(raw, PREPAID_ENV.STRIPE_WEBHOOK_SECRET);
  const res1 = mkRes();
  await webhook({ method: "POST", headers: { "stripe-signature": header }, query: {} }, res1, { env: PREPAID_ENV, billingStore: store, rawBody: raw });
  ok(res1.code === 200 && res1.body.prepaid === true, "webhook credits prepaid pack");
  const rec = await store.getBySession("cs_prepaid_wh");
  ok(rec && rec.credits_remaining_millicents === 10000, "webhook stored prepaid millicents");
  const res2 = mkRes();
  await webhook({ method: "POST", headers: { "stripe-signature": header }, query: {} }, res2, { env: PREPAID_ENV, billingStore: store, rawBody: raw });
  ok(res2.code === 200 && res2.body.duplicate === true, "duplicate webhook event is ignored");
  const rec2 = await store.getBySession("cs_prepaid_wh");
  ok(rec2.credits_remaining_millicents === 10000, "duplicate webhook does not double-credit");
}

{
  const res = mkRes();
  await checkout({ method: "GET", headers: { accept: "application/json" }, query: { plan: "prepaid_10" } }, res, { env: { STRIPE_SECRET_KEY: "sk_test" } });
  ok(res.code === 503 && res.body.error === "billing_not_configured", "prepaid checkout 503 without prepaid price id");
}

{
  const timedOut = {
    ...bundlePayeeClearanceTool,
    async run() {
      return { ok: true, result: { decision: "REVIEW" } };
    },
  };
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes("treasury.gov") || u.includes("ofac") || u.includes("sanction")) {
      throw new Error("timeout");
    }
    return new Response("{}", { status: 200 });
  };
  const result = await bundlePayeeClearanceTool.run(
    { name: "Example GmbH", iban: "DE89370400440532013000", vat: "DE811128135", type: "any" },
    { fetch: fetchImpl, env: {} },
  );
  ok(result.ok && result.result.decision !== "APPROVED", `fail-closed payee decision is ${result.result && result.result.decision}, not APPROVED`);
  ok(["REVIEW", "BLOCK", "FAIL"].includes(result.result.decision), "fail-closed decision is REVIEW, BLOCK, or FAIL");
}

{
  const unpaid = mkRes();
  await handler(
    { method: "GET", headers: {}, query: { tool: "bundle-payee-clearance", name: "Example GmbH", iban: "DE89370400440532013000" } },
    unpaid,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, fetch: async () => new Response("{}", { status: 200 }) },
  );
  ok(unpaid.code === 402 && unpaid.body && unpaid.body.x402Version === 2, "bundle paid route still returns x402 v2 402 without a key");
}

{
  const preview = mkRes();
  await handler(
    { method: "GET", headers: {}, query: { tool: "bundle-payee-clearance-preview", name: "Example GmbH", iban: "DE89370400440532013000" } },
    preview,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, fetch: async () => new Response("{}", { status: 200 }), lookup: async () => [{ address: "93.184.215.14", family: 4 }] },
  );
  ok(preview.code === 200, `bundle preview returns 200 (got ${preview.code})`);
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
