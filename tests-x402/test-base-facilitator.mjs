// Base x402 facilitator selection: PayAI by default, CDP behind X402_BASE_FACILITATOR=cdp,
// and PayAI fallback when CDP settle returns payment_settlement_failed.
// Run: node tests-x402/test-base-facilitator.mjs
import crypto from "node:crypto";
import {
  servePaid,
  challengeFor,
  resolveBaseFacilitator,
  exactBasePayloadFacilitatorAgnostic,
  cdpSettleNeedsPayaiFallback,
  CDP_FACILITATOR,
  PAYAI_FACILITATOR,
  BASE_CHAIN,
  USDC_BASE,
  BSC_CHAIN,
  USDC_BSC,
} from "../api/_lib/x402-paid.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
const { privateKey } = crypto.generateKeyPairSync("ed25519");
const cdpJwk = privateKey.export({ format: "jwk" });
const CDP_SECRET = Buffer.concat([
  Buffer.from(cdpJwk.d, "base64url"),
  Buffer.from(cdpJwk.x, "base64url"),
]).toString("base64");

const tool = {
  slug: "facilitator-route",
  path: "/api/x402/facilitator-route",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Facilitator route",
  description: "test tool for Base facilitator selection",
  tags: ["test"],
  params: { q: { description: "query" } },
  required: ["q"],
  exampleQuery: { q: "ok" },
  outputExample: { ok: true },
  outputSchema: { type: "object" },
  validate: (query) => (query && query.q ? { ok: true, value: query } : { ok: false, error: "q_required" }),
  run: async () => ({ ok: true, result: { ok: true, verdict: "allow" } }),
};

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) console.error(`::error::test-base-facilitator.mjs FAIL: ${m}`); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

function paymentHeader(network = BASE_CHAIN) {
  const accepted = network === BSC_CHAIN
    ? { scheme: "exact", network: BSC_CHAIN, amount: String(BigInt(tool.priceAtomic) * 1000000000000n), asset: USDC_BSC, payTo: PAYTO }
    : { scheme: "exact", network: BASE_CHAIN, amount: String(tool.priceAtomic), asset: USDC_BASE, payTo: PAYTO };
  return Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted,
    payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: accepted.amount, nonce: "0x01" } },
  })).toString("base64");
}

function cdpEnv(extra = {}) {
  return {
    SIPI_X402_PAY_TO_WALLET: PAYTO,
    CDP_API_KEY_ID: "test-cdp-key",
    CDP_API_KEY_SECRET: CDP_SECRET,
    ...extra,
  };
}

async function paidCall({ env, network = BASE_CHAIN, verify, settleByHost }) {
  const hits = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    hits.push({ url: u, auth: opts.headers && opts.headers.Authorization ? "yes" : "no" });
    if (u.includes("/verify") || u.includes("/settle")) {
      const host = u.startsWith(CDP_FACILITATOR) ? "cdp" : u.startsWith(PAYAI_FACILITATOR) ? "payai" : "other";
      const ep = u.endsWith("/verify") ? "verify" : "settle";
      if (ep === "verify") {
        const body = typeof verify === "function" ? verify(host) : (verify || { isValid: true, payer: "0xpayer" });
        return new Response(JSON.stringify(body));
      }
      const body = settleByHost ? settleByHost(host) : { success: true, transaction: "0xtx", network, payer: "0xpayer" };
      return new Response(JSON.stringify(body));
    }
    return new Response("{}", { status: 200 });
  };
  const res = mkRes();
  await servePaid(tool, {
    method: "GET",
    url: tool.path + "?q=ok",
    headers: { "payment-signature": paymentHeader(network) },
    query: { q: "ok" },
  }, res, { fetch: fetchImpl, env });
  return { res, hits };
}

ok(resolveBaseFacilitator({}) === "payai", "default flag resolves to payai");
ok(resolveBaseFacilitator({ CDP_API_KEY_ID: "id", CDP_API_KEY_SECRET: "secret" }) === "payai", "CDP keys alone still default to payai");
ok(resolveBaseFacilitator({ X402_BASE_FACILITATOR: "cdp", CDP_API_KEY_ID: "id", CDP_API_KEY_SECRET: "secret" }) === "cdp", "flag cdp with keys resolves to cdp");
ok(resolveBaseFacilitator({ X402_BASE_FACILITATOR: "cdp" }) === "payai", "flag cdp without keys stays on payai");
ok(resolveBaseFacilitator({ X402_BASE_FACILITATOR: "CDP", CDP_API_KEY_ID: "id", CDP_API_KEY_SECRET: "secret" }) === "cdp", "flag is case-insensitive");
ok(resolveBaseFacilitator({ X402_BASE_FACILITATOR: "payai", CDP_API_KEY_ID: "id", CDP_API_KEY_SECRET: "secret" }) === "payai", "explicit payai flag stays payai");
ok(resolveBaseFacilitator({ X402_BASE_FACILITATOR: "cdp", CDP_API_KEY_ID: "id", CDP_API_KEY_SECRET: "secret" }, { facilitator: "payai" }) === "payai", "tool.facilitator=payai pins PayAI");

ok(exactBasePayloadFacilitatorAgnostic({ x402Version: 2 }, { scheme: "exact", network: BASE_CHAIN, asset: USDC_BASE }), "Base exact USDC payload is facilitator-agnostic");
ok(!exactBasePayloadFacilitatorAgnostic({ x402Version: 2 }, { scheme: "exact", network: BSC_CHAIN, asset: USDC_BSC }), "BSC payload is not treated as Base exact");
ok(cdpSettleNeedsPayaiFallback({ success: false, errorReason: "payment_settlement_failed" }), "payment_settlement_failed triggers fallback");
ok(cdpSettleNeedsPayaiFallback({ success: false }), "missing settle reason maps to payment_settlement_failed fallback");
ok(cdpSettleNeedsPayaiFallback({ success: false, errorReason: "settle_failed", errorMessage: "A valid payment method is required. Please add a payment method at portal.cdp.coinbase.com" }), "CDP payment-method message triggers fallback");
ok(!cdpSettleNeedsPayaiFallback({ success: false, errorReason: "insufficient_funds" }), "insufficient_funds does not fall back");
ok(!cdpSettleNeedsPayaiFallback({ success: true }), "successful settle does not fall back");

{
  const ch = challengeFor(tool, PAYTO, { env: {} }).challenge;
  ok(ch.extensions && ch.extensions.bazaar && ch.extensions.bazaar.info && ch.extensions.bazaar.schema, "402 keeps extensions.bazaar metadata");
  ok(ch.accepts[0].amount === "5000" && ch.accepts[0].payTo === PAYTO && ch.accepts[0].network === BASE_CHAIN, "Base price, payTo, and network unchanged");
  ok(ch.accepts[1].network === BSC_CHAIN && ch.accepts[1].asset === USDC_BSC, "BSC accept unchanged");
  ok(ch.facilitator === PAYAI_FACILITATOR, "default 402 advertises PayAI for Base");
}

{
  const { res, hits } = await paidCall({
    env: cdpEnv(),
  });
  const verify = hits.find((h) => h.url.endsWith("/verify"));
  const settle = hits.find((h) => h.url.endsWith("/settle"));
  ok(res.code === 200 && res.body && res.body.ok === true, "default Base paid call succeeds");
  ok(verify && verify.url.startsWith(PAYAI_FACILITATOR) && verify.auth === "no", "default Base verify uses PayAI even when CDP keys are set");
  ok(settle && settle.url.startsWith(PAYAI_FACILITATOR) && settle.auth === "no", "default Base settle uses PayAI even when CDP keys are set");
  ok(!hits.some((h) => h.url.startsWith(CDP_FACILITATOR)), "default path never calls CDP");
}

{
  const { res, hits } = await paidCall({
    env: cdpEnv({ X402_BASE_FACILITATOR: "cdp" }),
  });
  const verify = hits.find((h) => h.url.endsWith("/verify"));
  const settle = hits.find((h) => h.url.endsWith("/settle"));
  ok(res.code === 200, "CDP flag paid call succeeds when CDP settle succeeds");
  ok(verify && verify.url.startsWith(CDP_FACILITATOR) && verify.auth === "yes", "flag cdp sends Base verify to CDP with JWT");
  ok(settle && settle.url.startsWith(CDP_FACILITATOR) && settle.auth === "yes", "flag cdp sends Base settle to CDP with JWT");
}

{
  const { res, hits } = await paidCall({
    env: cdpEnv({ X402_BASE_FACILITATOR: "cdp" }),
    settleByHost: (host) => host === "cdp"
      ? { success: false, errorReason: "payment_settlement_failed", errorMessage: "A valid payment method is required... add a payment method... portal.cdp.coinbase.com" }
      : { success: true, transaction: "0xpayai", network: BASE_CHAIN, payer: "0xpayer" },
  });
  const settles = hits.filter((h) => h.url.endsWith("/settle"));
  ok(res.code === 200 && res.body && res.body.x402 && res.body.x402.transaction === "0xpayai", "CDP payment_settlement_failed falls back to PayAI and returns 200");
  ok(settles.length === 2 && settles[0].url.startsWith(CDP_FACILITATOR) && settles[1].url.startsWith(PAYAI_FACILITATOR), "fallback settle order is CDP then PayAI");
  ok(settles[1].auth === "no", "PayAI fallback settle is unauthenticated");
}

{
  const { res, hits } = await paidCall({
    env: cdpEnv({ X402_BASE_FACILITATOR: "cdp" }),
    settleByHost: () => ({ success: false, errorReason: "insufficient_funds" }),
  });
  const settles = hits.filter((h) => h.url.endsWith("/settle"));
  ok(res.code === 402 && res.body.error === "insufficient_funds", "buyer-side settle failure stays 402");
  ok(settles.length === 1 && settles[0].url.startsWith(CDP_FACILITATOR), "insufficient_funds does not retry PayAI");
  ok(res.body.extensions && res.body.extensions.bazaar, "failed settle 402 still carries bazaar metadata");
}

{
  const { res, hits } = await paidCall({
    env: cdpEnv({ X402_BASE_FACILITATOR: "cdp" }),
    network: BSC_CHAIN,
  });
  const verify = hits.find((h) => h.url.endsWith("/verify"));
  const settle = hits.find((h) => h.url.endsWith("/settle"));
  ok(res.code === 200, "BSC paid call still succeeds");
  ok(verify && verify.url.startsWith(PAYAI_FACILITATOR), "BSC verify stays on PayAI when Base flag is cdp");
  ok(settle && settle.url.startsWith(PAYAI_FACILITATOR), "BSC settle stays on PayAI when Base flag is cdp");
}

{
  const res = mkRes();
  await servePaid(tool, { method: "GET", url: tool.path, headers: {}, query: {} }, res, {
    fetch: async () => { throw new Error("no fetch"); },
    env: cdpEnv(),
  });
  ok(res.code === 402 && res.body.extensions && res.body.extensions.bazaar, "unpaid 402 keeps bazaar");
  ok(res.body.accepts[0].amount === "5000" && res.body.accepts[0].payTo === PAYTO, "unpaid 402 keeps price and payTo");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
