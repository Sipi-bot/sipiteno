import "./fixtures/legacy-settlement-proof.mjs";
// Facilitator-fault classifier + ONE fallback settle (spec v2 s.9; Dec 2026
// outage where the public facilitator ran out of gas and buyers re-signed).
// Run: node tests-x402/test-facilitator-fault-fallback.mjs
import crypto from "node:crypto";
import {
  servePaid,
  classifySettleFailure,
  settleNeedsFacilitatorFallback,
  facilitatorOrder,
  nextFallbackFacilitator,
  facilitatorSuccessCounts,
  resetFacilitatorSuccessCountsForTests,
  FACILITATOR_URLS,
  PAYAI_FACILITATOR,
  ROUNDHOUSE_FACILITATOR,
  CDP_FACILITATOR,
  BASE_CHAIN,
  USDC_BASE,
} from "../api/_lib/x402-paid.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const { privateKey } = crypto.generateKeyPairSync("ed25519");
const cdpJwk = privateKey.export({ format: "jwk" });
const CDP_SECRET = Buffer.concat([
  Buffer.from(cdpJwk.d, "base64url"),
  Buffer.from(cdpJwk.x, "base64url"),
]).toString("base64");

const tool = {
  slug: "facilitator-fault",
  path: "/api/x402/facilitator-fault",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Facilitator fault",
  description: "test tool for facilitator-fault classifier and fallback",
  tags: ["test"],
  params: { q: { description: "query" } },
  required: ["q"],
  exampleQuery: { q: "ok" },
  outputExample: { ok: true },
  outputSchema: { type: "object" },
  validate: (query) => (query && query.q ? { ok: true, value: query } : { ok: false, error: "q_required" }),
  run: async () => ({ ok: true, result: { ok: true, verdict: "allow", secret_content: "paid-payload" } }),
};

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

function paymentHeader() {
  const accepted = { scheme: "exact", network: BASE_CHAIN, amount: String(tool.priceAtomic), asset: USDC_BASE, payTo: PAYTO };
  return Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted,
    payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: accepted.amount, nonce: "0x01" } },
  })).toString("base64");
}

function hostId(url) {
  const u = String(url);
  if (u.startsWith(PAYAI_FACILITATOR)) return "payai";
  if (u.startsWith(ROUNDHOUSE_FACILITATOR)) return "roundhouse";
  if (u.startsWith(CDP_FACILITATOR)) return "cdp";
  return "other";
}

// settleByHost: (host, payloadSeen) -> settle result object
async function paidCall({ env = {}, verify = { isValid: true, payer: "0xpayer" }, settleByHost, verifyByHost, resetCounts = true } = {}) {
  if (resetCounts) resetFacilitatorSuccessCountsForTests();
  const fullEnv = { SIPI_X402_PAY_TO_WALLET: PAYTO, ...env };
  const hits = [];
  const bodies = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes("/verify") || u.includes("/settle")) {
      const host = hostId(u);
      const ep = u.endsWith("/verify") ? "verify" : "settle";
      if (ep === "verify") {
        const body = verifyByHost ? verifyByHost(host) : verify;
        hits.push(host + ":verify");
        return new Response(JSON.stringify(body));
      }
      let payload = null;
      try { payload = JSON.parse(opts.body).paymentPayload; } catch {}
      bodies.push({ host, payload });
      hits.push(host + ":settle");
      const body = settleByHost ? settleByHost(host, payload) : { success: true, transaction: "0xtx-" + host, network: BASE_CHAIN, payer: "0xpayer" };
      return new Response(JSON.stringify(body));
    }
    return new Response("{}", { status: 200 });
  };
  const res = mkRes();
  await servePaid(tool, {
    method: "GET",
    url: tool.path + "?q=ok",
    headers: { "payment-signature": paymentHeader() },
    query: { q: "ok" },
  }, res, { fetch: fetchImpl, env: fullEnv });
  return { res, hits, bodies };
}

// --- classifier unit tests ----------------------------------------------------
ok(classifySettleFailure({ success: true }) === "settled", "successful settle classifies as settled");
ok(classifySettleFailure({ success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" }) === "facilitator_fault", "invalid_exact_evm_facilitator_insufficient_balance => facilitator_fault");
ok(classifySettleFailure({ success: false, invalidReason: "invalid_exact_evm_facilitator_insufficient_balance" }) === "facilitator_fault", "invalidReason spelling also classified");
ok(classifySettleFailure({ success: false, errorReason: "transaction_failed", errorMessage: "execution reverted: insufficient funds for gas * price + value" }) === "facilitator_fault", "transaction_failed with gas-shaped message => facilitator_fault (insufficient)");
ok(classifySettleFailure({ success: false, errorReason: "transaction_failed", errorMessage: "err: out of balance" }) === "facilitator_fault", "transaction_failed mentioning balance => facilitator_fault");
ok(classifySettleFailure({ success: false, errorReason: "transaction_failed", errorMessage: "gas required exceeds allowance" }) === "facilitator_fault", "transaction_failed mentioning gas => facilitator_fault");
ok(classifySettleFailure({ success: false, errorReason: "transaction_failed", errorMessage: "nonce too low" }) === "buyer_error", "transaction_failed without gas shape => buyer_error");
ok(classifySettleFailure({ success: false, errorReason: "invalid_exact_evm_signature" }) === "facilitator_fault", "invalid_exact_evm_signature at settle stage (verify already passed) => facilitator_fault");
ok(classifySettleFailure({ success: false, errorMessage: "free credits exhausted" }) === "facilitator_fault", "credits-exhausted message => facilitator_fault");
ok(classifySettleFailure({ success: false, errorReason: "insufficient_funds" }) === "buyer_error", "buyer insufficient_funds => buyer_error (not a fault)");
ok(classifySettleFailure(null) === "unknown", "null settle result => unknown");
ok(settleNeedsFacilitatorFallback({ success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" }), "facilitator fault needs fallback");
ok(settleNeedsFacilitatorFallback({ transportError: "facilitator_unavailable", detail: "abort (settle timeout)" }), "settle timeout/transport error needs fallback");
ok(!settleNeedsFacilitatorFallback({ success: false, errorReason: "insufficient_funds" }), "buyer error does not need fallback");
ok(!settleNeedsFacilitatorFallback({ success: true }), "success does not need fallback");
ok(classifySettleFailure({ success: false, errorReason: "invalid_exact_evm_signature" }) === "facilitator_fault" && !settleNeedsFacilitatorFallback({ success: true }), "signature fault only applies to failed settles");

// --- fallback order config ------------------------------------------------------
ok(JSON.stringify(facilitatorOrder({})) === '["payai","roundhouse","cdp"]', "default order payai,roundhouse,cdp");
ok(JSON.stringify(facilitatorOrder({ X402_FACILITATOR_ORDER: "cdp,payai" })) === '["cdp","payai"]', "env order respected");
ok(JSON.stringify(facilitatorOrder({ X402_FACILITATOR_ORDER: "bogus,payai" })) === '["payai"]', "unknown ids dropped");
ok(JSON.stringify(facilitatorOrder({ X402_FACILITATOR_ORDER: " , " })) === '["payai","roundhouse","cdp"]', "empty env falls back to default");
ok(nextFallbackFacilitator("payai", {}) === "roundhouse", "fallback after payai is roundhouse");
ok(nextFallbackFacilitator("roundhouse", {}) === "payai", "fallback after roundhouse is payai");
ok(nextFallbackFacilitator("cdp", {}) === "payai", "fallback after cdp is payai");
ok(FACILITATOR_URLS.roundhouse === ROUNDHOUSE_FACILITATOR, "roundhouse registered in facilitator URLs");

// --- fallback path: primary payai faults, roundhouse succeeds -------------------
{
  const { res, hits } = await paidCall({
    env: {},
    settleByHost: (host) => host === "payai"
      ? { success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" }
      : { success: true, transaction: "0xroundhouse", network: BASE_CHAIN, payer: "0xpayer" },
  });
  const settles = hits.filter((h) => h.endsWith(":settle"));
  ok(res.code === 200 && res.body && res.body.ok === true, "fallback to roundhouse succeeds => 200");
  ok(res.body.secret_content === "paid-payload", "paid content delivered after fallback settle");
  ok(res.body.x402 && res.body.x402.transaction === "0xroundhouse" && res.body.x402.paid === true, "charged once, transaction from fallback facilitator");
  ok(settles.length === 2 && settles[0] === "payai:settle" && settles[1] === "roundhouse:settle", "settle retried exactly once, on roundhouse, after payai fault");
  ok(facilitatorSuccessCounts().roundhouse === 1 && !facilitatorSuccessCounts().payai, "success counter credited roundhouse only");
}

// --- fallback uses the SAME signed payload ---------------------------------------
{
  const { bodies } = await paidCall({
    env: {},
    settleByHost: (host) => host === "payai"
      ? { success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" }
      : { success: true, transaction: "0xroundhouse", network: BASE_CHAIN, payer: "0xpayer" },
  });
  const settles = bodies.filter((b) => b.host === "payai" || b.host === "roundhouse");
  ok(settles.length === 2, "two settle calls captured");
  ok(settles[0].payload && settles[1].payload && JSON.stringify(settles[0].payload) === JSON.stringify(settles[1].payload), "fallback settle sends the SAME signed payload (nonce single-use, cannot double-charge)");
}

// --- fallback also faults => facilitator_unavailable, no charge, no delivery -----
{
  const { res, hits } = await paidCall({
    env: {},
    settleByHost: () => ({ success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" }),
  });
  const settles = hits.filter((h) => h.endsWith(":settle"));
  ok(res.code === 503 && res.body && res.body.code === "facilitator_unavailable", "both facilitators fault => 503 facilitator_unavailable");
  ok(res.body.error === "Facilitator unavailable" && res.body.x402Version === 2, "error body carries x402Version 2 and Facilitator unavailable");
  ok(res.body.retry_after === 60 && typeof res.body.note === "string" && res.body.note.includes("do not re-sign"), "retry_after 60 and do-not-re-sign note present");
  ok(JSON.stringify(res.body.facilitators_tried) === '["payai","roundhouse"]', "facilitators_tried lists payai then roundhouse");
  ok(typeof res.body.facilitator_success_counts === "object", "diagnostics field facilitator_success_counts present");
  ok(res.h["retry-after"] === "60", "Retry-After header set");
  ok(!JSON.stringify(res.body).includes("paid-payload") && !res.body.verdict && !res.body.x402?.paid, "no paid content delivered");
  ok(settles.length === 2, "exactly one fallback attempt (no third settle)");
}

// --- buyer-side failure is NOT a fault: no fallback, 402 --------------------------
{
  const { res, hits } = await paidCall({
    env: {},
    settleByHost: () => ({ success: false, errorReason: "insufficient_funds" }),
  });
  ok(res.code === 402 && res.body.error === "insufficient_funds", "buyer-side settle failure stays 402");
  ok(!hits.some((h) => h === "roundhouse:settle"), "no fallback settle for buyer error");
}

// --- bad signature BEFORE verify => 402, never a fault ----------------------------
{
  const { res, hits } = await paidCall({
    env: {},
    verifyByHost: () => ({ isValid: false, invalidReason: "invalid_exact_evm_signature", invalidMessage: "signature does not match" }),
  });
  ok(res.code === 402 && res.body.error === "invalid_exact_evm_signature", "verify-stage bad signature => 402 challenge");
  ok(!hits.some((h) => h.endsWith(":settle")), "no settle after failed verify");
  ok(!hits.some((h) => h === "roundhouse:verify"), "no fallback verify for buyer error");
}

// --- settle timeout (transport error) on primary => fallback tried -----------------
{
  const { res, hits } = await paidCall({
    env: {},
    settleByHost: (host) => host === "payai"
      ? { transportError: "facilitator_unavailable", detail: "abort (25s settle timeout)" }
      : { success: true, transaction: "0xroundhouse", network: BASE_CHAIN, payer: "0xpayer" },
  });
  ok(res.code === 200 && res.body.x402 && res.body.x402.transaction === "0xroundhouse", "settle timeout on primary falls back and succeeds");
  ok(hits.filter((h) => h.endsWith(":settle")).length === 2, "one fallback settle after timeout");
}

// --- env-configured fallback order -------------------------------------------------
{
  const { res, hits } = await paidCall({
    env: { X402_FACILITATOR_ORDER: "payai,cdp", CDP_API_KEY_ID: "test-cdp-key", CDP_API_KEY_SECRET: CDP_SECRET },
    settleByHost: (host) => host === "payai"
      ? { success: false, errorReason: "transaction_failed", errorMessage: "insufficient funds for gas" }
      : host === "cdp"
        ? { success: true, transaction: "0xcdp", network: BASE_CHAIN, payer: "0xpayer" }
        : { success: false, errorReason: "unreachable_facilitator" },
  });
  ok(res.code === 200 && res.body.x402 && res.body.x402.transaction === "0xcdp", "X402_FACILITATOR_ORDER=payai,cdp falls back to cdp");
  ok(!hits.some((h) => h === "roundhouse:settle"), "roundhouse skipped when not in configured order");
}

// --- cdp fallback target skipped without CDP keys -----------------------------------
{
  const { res, hits } = await paidCall({
    env: { X402_FACILITATOR_ORDER: "payai,cdp" },
    settleByHost: () => ({ success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" }),
  });
  const settles = hits.filter((h) => h.endsWith(":settle"));
  ok(res.code === 503 && res.body.code === "facilitator_unavailable", "unusable cdp fallback is skipped, fault surfaces as facilitator_unavailable");
  ok(settles.length === 1 && JSON.stringify(res.body.facilitators_tried) === '["payai"]', "no settle attempted against cdp without API keys");
}

// --- PayAI credits exhausted at settle => fallback ---------------------------------
{
  const { res, hits } = await paidCall({
    env: {},
    settleByHost: (host) => host === "payai"
      ? { success: false, errorReason: "transaction_failed", errorMessage: "PayAI free credits exhausted for this payTo" }
      : { success: true, transaction: "0xroundhouse", network: BASE_CHAIN, payer: "0xpayer" },
  });
  ok(res.code === 200 && res.body.x402 && res.body.x402.transaction === "0xroundhouse", "credits-exhausted settle failure falls back to roundhouse");
  ok(hits.filter((h) => h.endsWith(":settle")).length === 2, "exactly one fallback settle after credits exhaustion");
}

// --- legacy CDP billing failure still falls back to PayAI --------------------------
{
  const cdpEnv = { SIPI_X402_PAY_TO_WALLET: PAYTO, CDP_API_KEY_ID: "test-cdp-key", CDP_API_KEY_SECRET: CDP_SECRET, X402_BASE_FACILITATOR: "cdp" };
  const { res, hits } = await paidCall({
    env: cdpEnv,
    settleByHost: (host) => host === "cdp"
      ? { success: false, errorReason: "payment_settlement_failed", errorMessage: "add a payment method at portal.cdp.coinbase.com" }
      : { success: true, transaction: "0xpayai", network: BASE_CHAIN, payer: "0xpayer" },
  });
  const settles = hits.filter((h) => h.endsWith(":settle"));
  ok(res.code === 200 && res.body.x402 && res.body.x402.transaction === "0xpayai", "legacy CDP billing failure falls back to PayAI and succeeds");
  ok(settles.length === 2 && settles[0] === "cdp:settle" && settles[1] === "payai:settle", "legacy fallback order is cdp then payai");
}

// --- success counters accumulate -----------------------------------------------------
{
  resetFacilitatorSuccessCountsForTests();
  await paidCall({ env: {}, resetCounts: false });
  await paidCall({ env: {}, resetCounts: false });
  ok(facilitatorSuccessCounts().payai === 2, "success counter accumulates per facilitator");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
