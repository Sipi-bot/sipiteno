// All-Access annual bundle: checkout, webhook provisioning, monthly quota, pricing math.
// Run: node tests-x402/test-all-access-billing.mjs
import { readFileSync } from "node:fs";
import checkout from "../api/billing/checkout.mjs";
import webhook from "../api/billing/webhook.mjs";
import claim from "../api/billing/claim.mjs";
import auditLog from "../api/billing/audit-log.mjs";
import handler from "../api/x402/[tool].mjs";
import { createMemoryBillingStore } from "../api/_lib/billing-store.mjs";
import { hashApiKey } from "../api/_lib/billing-keys.mjs";
import { signStripePayload } from "../api/_lib/stripe-billing.mjs";
import { issueOrRenewKey, refreshAnnualMonthlyQuota } from "../api/_lib/billing-issue.mjs";
import {
  CARD_PLANS,
  ALL_ACCESS_PRICE_FALLBACK,
  planById,
  planFromPriceId,
  stripeEnv,
} from "../api/_lib/billing-config.mjs";
import { allAccessSaving, ALL_ACCESS_BUNDLE_USD, ALL_ACCESS_ITEMS } from "../src/data/all-access-pricing.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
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

const STRIPE_ENV = {
  SIPI_X402_PAY_TO_WALLET: PAYTO,
  STRIPE_SECRET_KEY: "sk_test_billing_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_test_billing_dummy",
  STRIPE_PRICE_STARTER: "price_starter_test",
  STRIPE_PRICE_PRO: "price_pro_test",
};

const YEAR = Math.floor(Date.now() / 1000);
const YEAR_END = YEAR + 86400 * 365;

function stripeFetch(session = {}) {
  const plan = session.plan || "all_access_annual";
  const priceId = plan === "all_access_annual"
    ? (session.priceId || ALL_ACCESS_PRICE_FALLBACK)
    : plan === "pro" ? "price_pro_test" : "price_starter_test";
  const periodEnd = plan === "all_access_annual" ? YEAR_END : YEAR + 86400 * 30;
  return async (u, o = {}) => {
    const url = String(u);
    if (url.includes("/v1/checkout/sessions") && (o.method || "GET") === "POST") {
      const body = String(o.body || "");
      session.lastCheckoutBody = body;
      return new Response(JSON.stringify({ id: "cs_all_access", url: "https://checkout.stripe.com/c/pay/cs_all_access", mode: "subscription" }), { status: 200 });
    }
    if (url.includes("/v1/checkout/sessions/cs_all_access")) {
      return new Response(JSON.stringify({
        id: "cs_all_access",
        status: "complete",
        payment_status: "paid",
        customer: "cus_all",
        metadata: session.omitMeta ? {} : { plan },
        subscription: {
          id: "sub_all_access",
          current_period_start: YEAR,
          current_period_end: periodEnd,
          metadata: session.omitMeta ? {} : { plan },
          items: { data: [{ price: { id: priceId } }] },
        },
      }), { status: 200 });
    }
    if (url.includes("/v1/subscriptions/sub_all_access") || url.includes("/v1/subscriptions/sub_link")) {
      return new Response(JSON.stringify({
        id: url.includes("sub_link") ? "sub_link" : "sub_all_access",
        status: "active",
        current_period_start: YEAR,
        current_period_end: periodEnd,
        metadata: session.omitMeta ? {} : { plan },
        items: { data: [{ price: { id: priceId } }] },
      }), { status: 200 });
    }
    if (url.includes("facilitator") || url.includes("/platform/v2/x402/")) {
      return new Response(JSON.stringify({ isValid: true, success: true, transaction: "0xtx" }));
    }
    return new Response("{}", { status: 200 });
  };
}

ok(planById("all_access_annual") === CARD_PLANS.all_access_annual, "planById recognizes all_access_annual");
ok(CARD_PLANS.all_access_annual.quota === 15000 && CARD_PLANS.all_access_annual.interval === "year", "All-Access is Pro quota for a year");
ok(stripeEnv({}).all_access_annual === ALL_ACCESS_PRICE_FALLBACK, "missing env falls back to the live All-Access price id");
ok(planFromPriceId(ALL_ACCESS_PRICE_FALLBACK, STRIPE_ENV) === CARD_PLANS.all_access_annual, "live price id maps to all_access_annual");
ok(planFromPriceId("price_custom_all", { ...STRIPE_ENV, STRIPE_PRICE_ALL_ACCESS_ANNUAL: "price_custom_all" }) === CARD_PLANS.all_access_annual, "env price id maps to all_access_annual");

const saving = allAccessSaving();
ok(ALL_ACCESS_BUNDLE_USD === 490, "bundle price is $490");
ok(saving.listAnnualUsd === 99 * 12 + 29 * 12 + 29 * 12 + 49 + 99, `list annual is ${saving.listAnnualUsd}`);
ok(saving.saveAnnualUsd === saving.listAnnualUsd - 490, `annual saving is ${saving.saveAnnualUsd}`);
ok(saving.listMonthlyUsd === Number((saving.listAnnualUsd / 12).toFixed(2)), "monthly list equivalent is list/12");
ok(saving.saveMonthlyUsd === Number((saving.saveAnnualUsd / 12).toFixed(2)), "monthly saving is annual saving / 12");
ok(ALL_ACCESS_ITEMS.some((i) => i.id === "compliance_api_pro" && i.unit_usd === CARD_PLANS.pro.price_usd), "Compliance API Pro list price matches billing-config");
// The approved 3-tier pricing page (31 Dec 2026) sells the Compliance Pack through Stripe Checkout.
const pricingPage = readFileSync("src/pages/Pricing.tsx", "utf8");
ok(!pricingPage.includes("AllAccessCard") && pricingPage.includes("/api/billing/checkout?plan=starter"), "pricing page renders the approved compliance-pack checkout");
ok(readFileSync("src/pages/CompliancePack.tsx", "utf8").includes("AllAccessCard"), "compliance-pack renders All-Access card");
ok(readFileSync("src/pages/AgentHome.tsx", "utf8").includes("AllAccessCard"), "homepage renders All-Access card");
ok(readFileSync("src/components/AllAccessCard.tsx", "utf8").includes("All-Access, $490/year"), "card title is All-Access, $490/year");
ok(!/limited seats|only \d+ left|testimonial/i.test(readFileSync("src/components/AllAccessCard.tsx", "utf8")), "card claims no fake scarcity or testimonials");

{
  const captured = {};
  const res = mkRes();
  await checkout(
    { method: "GET", headers: { accept: "application/json" }, query: { plan: "all_access_annual" } },
    res,
    { env: STRIPE_ENV, fetch: stripeFetch(captured) },
  );
  ok(res.code === 200 && res.body.plan === "all_access_annual" && res.body.url, "checkout plan=all_access_annual returns session url");
  ok(String(captured.lastCheckoutBody || "").includes(encodeURIComponent(ALL_ACCESS_PRICE_FALLBACK)) || String(captured.lastCheckoutBody || "").includes(ALL_ACCESS_PRICE_FALLBACK), "checkout uses the live All-Access price id");
}

{
  const res = mkRes();
  await checkout(
    { method: "GET", headers: { accept: "application/json" }, query: { plan: "all_access_annual" } },
    res,
    { env: { STRIPE_SECRET_KEY: "sk_test_billing_dummy" }, fetch: stripeFetch() },
  );
  ok(res.code === 200 && res.body.plan === "all_access_annual", "All-Access checkout works with secret + fallback price even if starter/pro env missing");
}

const store = createMemoryBillingStore();
{
  const raw = JSON.stringify({
    id: "evt_all_checkout",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_all_access",
        mode: "subscription",
        customer: "cus_all",
        subscription: "sub_all_access",
        metadata: { plan: "all_access_annual" },
      },
    },
  });
  const res = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": signStripePayload(raw, STRIPE_ENV.STRIPE_WEBHOOK_SECRET) } },
    res,
    { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: store, rawBody: raw },
  );
  ok(res.code === 200 && res.body.received === true, "webhook checkout.session.completed accepted for All-Access");
  const rec = await store.getBySubscription("sub_all_access");
  ok(rec && rec.plan === "all_access_annual" && rec.quota_remaining === 15000 && rec.status === "active", "checkout issues sipi_ key with 15k quota");
  const spanDays = (Date.parse(rec.period_end) - Date.parse(rec.period_start)) / 86400000;
  ok(spanDays > 300, `All-Access period lasts about a year (got ${spanDays.toFixed(1)} days)`);

  const c1 = mkRes();
  await claim({ method: "GET", headers: {}, query: { session_id: "cs_all_access" } }, c1, { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: store });
  ok(c1.code === 200 && String(c1.body.api_key || "").startsWith("sipi_") && c1.body.plan === "all_access_annual", "claim shows sipi_ key for All-Access");
  const issued = c1.body.api_key;

  const paidRes = mkRes();
  await handler(
    { method: "GET", headers: { authorization: "Bearer " + issued }, query: { tool: "iban-check", iban: "GB29NWBK60161331926819" } },
    paidRes,
    { fetch: stripeFetch(), env: STRIPE_ENV, billingStore: store, lookup: async () => [{ address: "93.184.215.14", family: 4 }] },
  );
  ok(paidRes.code === 200 && paidRes.body.x402.plan === "all_access_annual", "All-Access sipi_ key serves compliance call");

  const audit = mkRes();
  await auditLog(
    { method: "GET", headers: { authorization: "Bearer " + issued }, query: {} },
    audit,
    { env: STRIPE_ENV, billingStore: store },
  );
  ok(audit.code === 200 && Array.isArray(audit.body.entries) && audit.body.entries.length >= 1, "All-Access audit-log export works like Pro");
}

{
  const linkStore = createMemoryBillingStore();
  const raw = JSON.stringify({
    id: "evt_payment_link",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_all_access",
        mode: "subscription",
        customer: "cus_all",
        subscription: "sub_link",
        metadata: {},
      },
    },
  });
  const res = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": signStripePayload(raw, STRIPE_ENV.STRIPE_WEBHOOK_SECRET) } },
    res,
    { env: STRIPE_ENV, fetch: stripeFetch({ omitMeta: true }), billingStore: linkStore, rawBody: raw },
  );
  const rec = await linkStore.getBySubscription("sub_link");
  ok(res.code === 200 && rec && rec.plan === "all_access_annual" && rec.quota_remaining === 15000, "Payment Link checkout without metadata.plan provisions All-Access from price id");
}

{
  const subStore = createMemoryBillingStore();
  const raw = JSON.stringify({
    id: "evt_sub_created",
    type: "customer.subscription.created",
    data: {
      object: {
        id: "sub_all_access",
        object: "subscription",
        status: "active",
        customer: "cus_all",
        current_period_start: YEAR,
        current_period_end: YEAR_END,
        metadata: {},
        items: { data: [{ price: { id: ALL_ACCESS_PRICE_FALLBACK } }] },
      },
    },
  });
  const res = mkRes();
  await webhook(
    { method: "POST", headers: { "stripe-signature": signStripePayload(raw, STRIPE_ENV.STRIPE_WEBHOOK_SECRET) } },
    res,
    { env: STRIPE_ENV, fetch: stripeFetch(), billingStore: subStore, rawBody: raw },
  );
  const rec = await subStore.getBySubscription("sub_all_access");
  ok(res.code === 200 && rec && rec.plan === "all_access_annual" && rec.quota_remaining === 15000, "customer.subscription.created provisions All-Access from price id");
}

{
  const monthStore = createMemoryBillingStore();
  const issued = await issueOrRenewKey(monthStore, {
    subscription_id: "sub_month",
    customer_id: "cus_month",
    plan: CARD_PLANS.all_access_annual,
    period_start: new Date(Date.now() - 31 * 86400e3).toISOString(),
    period_end: new Date(Date.now() + 300 * 86400e3).toISOString(),
    session_id: "cs_month",
  });
  const rec = await monthStore.getByHash(hashApiKey(issued.api_key));
  rec.quota_remaining = 12;
  rec.quota_window_start = new Date(Date.now() - 31 * 86400e3).toISOString();
  await monthStore.upsertKey(rec);
  const refreshed = await refreshAnnualMonthlyQuota(monthStore, await monthStore.getByHash(hashApiKey(issued.api_key)));
  ok(refreshed.quota_remaining === 15000, "All-Access monthly quota resets after 30 days while the annual period is still open");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
