// Partner auth for RapidAPI / Apify marketplace traffic.
// Run: node tests-x402/test-partner-auth.mjs
import handler from "../api/x402/[tool].mjs";
import { createMemoryBillingStore } from "../api/_lib/billing-store.mjs";
import { hashApiKey, generateApiKey, generateKeyId } from "../api/_lib/billing-keys.mjs";
import { CARD_PLANS, CARD_COMPLIANCE_SLUGS } from "../api/_lib/billing-config.mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import { timingSafeEqualStr } from "../api/_lib/partner-auth.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) console.error(`::error::test-partner-auth.mjs FAIL: ${m}`); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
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
    { fetch: async () => new Response("{}", { status: 200 }), env, billingStore: store, lookup: async () => [{ address: "93.184.215.14", family: 4 }] },
  );
  return res;
}

ok(PAID.length >= 673, `PAID registry has not shrunk below 673 (got ${PAID.length})`);
ok(toolList().length === PAID.length + 1, `MCP tools = PAID + 1 (got ${toolList().length})`);
ok(CARD_COMPLIANCE_SLUGS.length === 10, `compliance pack has 10 slugs (got ${CARD_COMPLIANCE_SLUGS.length})`);
ok(timingSafeEqualStr("abc", "abc") === true, "constant-time compare accepts equal secrets");
ok(timingSafeEqualStr("abc", "abd") === false, "constant-time compare rejects different secrets");
ok(timingSafeEqualStr("short", "longer-secret") === false, "constant-time compare rejects length mismatch");

const RAPID = "rapid-proxy-secret-test-value";
const PARTNER_RAW = "partner-static-key-value-001";
const PARTNER_HASH = hashApiKey(PARTNER_RAW);

{
  const unpaid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" });
  ok(unpaid.code === 402 && unpaid.body.x402Version === 2, "missing partner env keeps unpaid 402");
  const ignored = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { "x-rapidapi-proxy-secret": RAPID },
  });
  ok(ignored.code === 402, "RapidAPI header without env is ignored and stays 402");
}

{
  const env = { SIPI_X402_PAY_TO_WALLET: PAYTO, RAPIDAPI_PROXY_SECRET: RAPID };
  const paid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { "x-rapidapi-proxy-secret": RAPID },
    env,
  });
  ok(paid.code === 200 && paid.body.valid === true && paid.body.x402.rail === "partner", "valid RapidAPI secret serves iban-check");
  ok(paid.h["x-partner"] === "rapidapi", "RapidAPI response sets X-Partner: rapidapi");

  const bad = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { "x-rapidapi-proxy-secret": "wrong-secret" },
    env,
  });
  ok(bad.code === 401 && bad.body.error === "invalid_rapidapi_proxy_secret", "wrong RapidAPI secret is fail-closed 401");

  const other = await callTool("fx-rate", { from: "USD", to: "EUR" }, {
    headers: { "x-rapidapi-proxy-secret": RAPID },
    env,
  });
  ok(other.code === 402, "non-compliance endpoint ignores RapidAPI secret and stays 402");
}

{
  const env = { SIPI_X402_PAY_TO_WALLET: PAYTO, PARTNER_KEYS: PARTNER_HASH + ",not-a-hash" };
  const paid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer " + PARTNER_RAW },
    env,
  });
  ok(paid.code === 200 && paid.h["x-partner"] === "partner", "PARTNER_KEYS hash accepts matching Bearer");

  const miss = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer not-the-partner-key" },
    env,
  });
  ok(miss.code === 402, "unknown Bearer with PARTNER_KEYS set falls through to 402");
}

{
  const store = createMemoryBillingStore();
  const api_key = generateApiKey();
  await store.upsertKey({
    key_hash: hashApiKey(api_key),
    key_id: generateKeyId(),
    plan: CARD_PLANS.partner.id,
    quota_limit: CARD_PLANS.partner.quota,
    quota_remaining: CARD_PLANS.partner.quota,
    period_start: new Date().toISOString(),
    period_end: new Date(Date.now() + 86400e3 * 30).toISOString(),
    stripe_customer_id: null,
    stripe_subscription_id: "partner:test",
    status: "active",
  });
  const env = { SIPI_X402_PAY_TO_WALLET: PAYTO };
  const paid = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer " + api_key },
    env,
    store,
  });
  ok(paid.code === 200 && paid.h["x-partner"] === "apify" && paid.body.x402.partner === "apify", "sipi_ partner-plan key serves compliance route");

  const starter = generateApiKey();
  await store.upsertKey({
    key_hash: hashApiKey(starter),
    key_id: generateKeyId(),
    plan: "starter",
    quota_limit: 2500,
    quota_remaining: 2500,
    period_start: new Date().toISOString(),
    period_end: new Date(Date.now() + 86400e3 * 30).toISOString(),
    stripe_customer_id: "cus",
    stripe_subscription_id: "sub_starter",
    status: "active",
  });
  const starterCall = await callTool("iban-check", { iban: "GB29NWBK60161331926819" }, {
    headers: { authorization: "Bearer " + starter },
    env: { ...env, STRIPE_SECRET_KEY: "sk_test", STRIPE_PRICE_STARTER: "price_s", STRIPE_PRICE_PRO: "price_p" },
    store,
  });
  ok(starterCall.code === 200 && starterCall.body.x402.rail === "card", "starter sipi_ key still uses the card rail");
}

{
  const env = { SIPI_X402_PAY_TO_WALLET: PAYTO, RAPIDAPI_PROXY_SECRET: RAPID };
  const badInput = await callTool("iban-check", { iban: "!!" }, {
    headers: { "x-rapidapi-proxy-secret": RAPID },
    env,
  });
  ok(badInput.code === 400 && badInput.body.charged === false, "partner auth still fail-closes invalid input");
}

{
  const checkout = (await import("../api/billing/checkout.mjs")).default;
  const res = mkRes();
  await checkout(
    { method: "GET", headers: { accept: "application/json" }, query: { plan: "partner" } },
    res,
    { env: { STRIPE_SECRET_KEY: "sk_test", STRIPE_PRICE_STARTER: "price_s", STRIPE_PRICE_PRO: "price_p" } },
  );
  ok(res.code === 400 && res.body.error === "invalid_plan", "checkout rejects partner plan");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
