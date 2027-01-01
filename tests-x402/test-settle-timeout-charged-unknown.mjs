import "./fixtures/legacy-settlement-proof.mjs";
// charged:"unknown" for uncertain settlement outcomes (settle timeout/fault
// after verification) in both the HTTP path and the MCP path. Pre-settlement
// failures keep charged:false. Run: node tests-x402/test-settle-timeout-charged-unknown.mjs
import crypto from "node:crypto";
import fs from "node:fs";
import * as paid from "../api/_lib/x402-paid.mjs";
import {
  servePaid,
  resetFacilitatorSuccessCountsForTests,
  BASE_CHAIN,
  USDC_BASE,
} from "../api/_lib/x402-paid.mjs";
import { callPaidTool } from "../api/mcp-x402.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

const tool = {
  slug: "settle-unknown",
  path: "/api/x402/settle-unknown",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Settle unknown",
  description: "test tool for charged:unknown on uncertain settlement",
  tags: ["test"],
  params: { q: { description: "query" } },
  required: ["q"],
  exampleQuery: { q: "ok" },
  outputExample: { ok: true },
  outputSchema: { type: "object" },
  validate: (query) => (query && query.q ? { ok: true, value: query } : { ok: false, error: "q_required" }),
  run: async () => ({ ok: true, result: { ok: true, verdict: "allow", secret_content: "paid-payload" } }),
};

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

// settleByHost: (host) -> settle result object; settleThrow: throw instead
async function paidCall({ verify = { isValid: true, payer: "0xpayer" }, settleByHost, settleThrow, settleStatus = 200, runError, env = {} } = {}) {
  resetFacilitatorSuccessCountsForTests();
  let settleCalls = 0;
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.endsWith("/verify")) return new Response(JSON.stringify(verify));
    if (u.endsWith("/settle")) {
      settleCalls++;
      if (settleThrow) throw new Error("abort (25s settle timeout)");
      return new Response(JSON.stringify(settleByHost ? settleByHost(u) : { success: true, transaction: "0xtx", network: BASE_CHAIN, payer: "0xpayer" }), { status: settleStatus });
    }
    return new Response("{}", { status: 200 });
  };
  const t = runError ? { ...tool, run: async () => { throw new Error("upstream down"); } } : tool;
  const res = mkRes();
  await servePaid(t, {
    method: "GET",
    url: tool.path + "?q=ok",
    headers: { "payment-signature": paymentHeader() },
    query: { q: "ok" },
  }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, ...env } });
  return { res, settleCalls: settleCalls };
}

// --- unit: settleOutcomeUncertain --------------------------------------------
const settleOutcomeUncertain = typeof paid.settleOutcomeUncertain === "function" ? paid.settleOutcomeUncertain : () => undefined;
ok(settleOutcomeUncertain({ transportError: "facilitator_unavailable" }) === true, "transport error => uncertain");
ok(settleOutcomeUncertain({ success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" }) === true, "facilitator fault => uncertain");
ok(settleOutcomeUncertain({ success: false, errorReason: "insufficient_funds" }) === false, "buyer error => NOT uncertain");
ok(settleOutcomeUncertain({ success: true }) === false, "success => NOT uncertain");
ok(settleOutcomeUncertain(null) === true, "null => uncertain");

// --- HTTP: both settlement attempts time out => 503, charged "unknown" --------
{
  const { res, settleCalls } = await paidCall({ settleThrow: true });
  ok(res.code === 503 && res.body.code === "facilitator_unavailable", "both settles time out => 503 facilitator_unavailable");
  ok(res.body.charged === "unknown", `charged is "unknown" (got ${JSON.stringify(res.body.charged)})`);
  ok(typeof res.body.note === "string" && res.body.note.includes("do not re-sign"), "do-not-re-sign guidance kept");
  ok(res.h["retry-after"] === "60" && res.body.retry_after === 60, "Retry-After 60 header and body");
  ok(settleCalls === 2, "exactly one fallback settle attempted");
  ok(!JSON.stringify(res.body).includes("paid-payload"), "no paid content delivered");
}

// --- HTTP: primary times out, fallback fails with a DIFFERENT error -----------
{
  const { res } = await paidCall({
    settleByHost: (u) => (String(u).startsWith("https://facilitator.payai.network"))
      ? { transportError: "facilitator_unavailable", detail: "abort (25s settle timeout)" }
      : { success: false, errorReason: "insufficient_funds" },
  });
  ok(res.code === 503 && res.body.code === "facilitator_unavailable", "timeout then buyer-error fallback => still 503, not 402");
  ok(res.body.charged === "unknown", "uncertain primary dominates: charged is \"unknown\"");
  ok(typeof res.body.note === "string" && res.body.note.includes("do not re-sign"), "do-not-re-sign guidance kept");
}

// --- HTTP: primary times out, fallback SUCCEEDS => success stays success ------
{
  const { res, settleCalls } = await paidCall({
    settleByHost: (u) => (String(u).startsWith("https://facilitator.payai.network"))
      ? { transportError: "facilitator_unavailable", detail: "abort (25s settle timeout)" }
      : { success: true, transaction: "0xfallback", network: BASE_CHAIN, payer: "0xpayer" },
  });
  ok(res.code === 200 && res.body.x402 && res.body.x402.paid === true && res.body.x402.transaction === "0xfallback", "timeout then fallback success => 200 paid, success not rewritten");
  ok(settleCalls === 2, "fallback settle attempted after timeout");
}

// --- HTTP: non-JSON settle response (facilitator_http_502) => 503 unknown -----
{
  const { res } = await paidCall({
    settleByHost: () => "<html>Bad Gateway</html>",
  });
  ok(res.code === 503 && res.body.code === "facilitator_unavailable", "non-JSON settle response => 503 facilitator_unavailable");
  ok(res.body.charged === "unknown", `non-JSON settle => charged "unknown" (got ${JSON.stringify(res.body.charged)})`);
}

// --- HTTP: pre-settlement failures keep charged:false --------------------------
{
  const { res } = await paidCall({ runError: true });
  ok(res.code === 502 && res.body.charged === false, "tool run failure before settle => charged:false");
}
{
  // CDP facilitator selected but credentials missing: 503 charged:false BEFORE any settle
  const t = { ...tool, facilitator: "cdp" };
  const env = { CDP_BASE_FACILITATOR: undefined, X402_BASE_FACILITATOR: "cdp" };
  delete env.CDP_API_KEY_ID; delete env.CDP_API_KEY_SECRET;
  const fetchImpl = async (url) => new Response(JSON.stringify(String(url).endsWith("/verify") ? { isValid: true, payer: "0xpayer" } : { success: true }));
  const res = mkRes();
  await servePaid(t, {
    method: "GET", url: tool.path + "?q=ok", headers: { "payment-signature": paymentHeader() }, query: { q: "ok" },
  }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, ...env } });
  ok(res.code === 503 && res.body.charged === false, `missing CDP credentials before settle => charged:false (got ${res.code}/${JSON.stringify(res.body && res.body.charged)})`);
  ok(res.body.note && String(res.body.note).includes("no payment was taken"), "missing CDP note says no payment taken");
}
{
  // verify fails BEFORE settle => 402, no settle call, no charged field at all
  const { res, settleCalls } = await paidCall({ verify: { isValid: false, invalidReason: "insufficient_funds" } });
  ok(res.code === 402 && settleCalls === 0, "verify failure => 402 before any settle");
  ok(res.body.charged === undefined || res.body.charged === false, "no charged:true leaks on pre-settlement 402");
}
{
  // definite buyer-side settle failure => 402 (definitely uncharged), not unknown
  const { res } = await paidCall({ settleByHost: () => ({ success: false, errorReason: "insufficient_funds" }) });
  ok(res.code === 402 && res.body.error === "insufficient_funds", "buyer-side settle failure stays 402");
  ok(res.body.charged === undefined || res.body.charged === false, "buyer-side settle failure is NOT charged:unknown");
}

// --- MCP: callPaidTool ----------------------------------------------------------
const mcpPayment = {
  x402Version: 2,
  accepted: { scheme: "exact", network: BASE_CHAIN, amount: String(tool.priceAtomic), asset: USDC_BASE, payTo: PAYTO, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } },
  payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: String(tool.priceAtomic), nonce: "0x01" } },
};
const mcpMeta = { "x402/payment": Buffer.from(JSON.stringify(mcpPayment)).toString("base64") };

// Register a synthetic paid tool on the MCP surface via env-independent path:
// use iban_check (offline, real paid tool) with a mocked facilitator fetch.
async function mcpCall({ fetchImpl, args, env }) {
  return callPaidTool("iban_check", args || { iban: "GB29NWBK60161331926819", bic: "NWBKGB2L" }, mcpMeta, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO, ...env } });
}

// MCP: both settle attempts time out => charged "unknown"
{
  const out = await mcpCall({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.endsWith("/verify")) return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ isValid: true, payer: "0xabc" }) };
      throw new Error("abort (25s settle timeout)");
    },
  });
  const sc = out.structuredContent;
  ok(out.isError === true && sc.http_status === 503 && sc.code === "facilitator_unavailable", "MCP: settle timeouts => isError, http_status 503 facilitator_unavailable");
  ok(sc.charged === "unknown", `MCP: charged is "unknown" (got ${JSON.stringify(sc.charged)})`);
  ok(typeof sc.note === "string" && sc.note.includes("do not re-sign"), "MCP: do-not-re-sign guidance kept");
}

// MCP: pre-settlement failures stay charged:false
{
  const out = await mcpCall({ fetchImpl: async () => { throw new Error("never called"); }, args: {} });
  const sc = out.structuredContent;
  ok(out.isError === true && sc.http_status === 400 && sc.charged === false, `MCP: invalid input before settlement => charged:false (got ${JSON.stringify(sc.charged)})`);
}
{
  // verify failure => 402 PaymentRequired (no charged:true leak)
  const out = await mcpCall({
    fetchImpl: async (url) => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify(String(url).endsWith("/verify") ? { isValid: false, invalidReason: "insufficient_funds" } : { success: true }) }),
  });
  const sc = out.structuredContent;
  ok(out.isError === true && sc.error === "insufficient_funds" && sc.charged === undefined, "MCP: verify failure => 402 reason, no charged:unknown");
}

// --- Store Check: settle timeout after a real result => 503 charged "unknown" --
{
  const storeCheck = (await import("../api/x402-store-check.mjs")).default;
  const backendResult = { domain: "mudwtr.com", checked_at: "2027-01-01T00:00:00Z", questions: [{ key: "return_window", answer: "30 days", verdict: "present" }] };
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes("store-check.fly.dev/api/check")) return { ok: true, status: 200, json: async () => backendResult };
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xabc" }));
    if (u.endsWith("/settle")) throw new Error("abort (25s settle timeout)");
    return new Response("{}", { status: 200 });
  };
  const res = mkRes();
  await storeCheck({
    method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers: { "payment-signature": paymentHeader() }, query: { domain: "mudwtr.com" },
  }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  ok(res.code === 503 && res.body.code === "facilitator_unavailable", "Store Check: settle timeout after real result => 503 facilitator_unavailable");
  ok(res.body.charged === "unknown", `Store Check: charged is "unknown" (got ${JSON.stringify(res.body.charged)})`);
  ok(typeof res.body.note === "string" && res.body.note.includes("do not re-sign"), "Store Check: do-not-re-sign guidance kept");
  ok(res.h["retry-after"] === "60", "Store Check: Retry-After 60 set");
}

// --- Pending, unknown and malformed settlement responses ----------------------
{
  const storeCheck = (await import("../api/x402-store-check.mjs")).default;
  const backendResult = { domain: "mudwtr.com", checked_at: "2027-01-01T00:00:00Z", questions: [{ key: "return_window", answer: "30 days", verdict: "present" }] };
  const cases = [
    { name: "settlement_pending HTTP 500", status: 500, body: { success: false, errorReason: "settlement_pending", transaction: "0xpendingtx", network: BASE_CHAIN }, single: true },
    { name: "settlement_pending HTTP 200", status: 200, body: { success: false, errorReason: "settlement_pending" }, single: true },
    { name: "processing", status: 200, body: { success: false, errorReason: "processing" }, single: true },
    { name: "unexpected_settle_error", status: 200, body: { success: false, errorReason: "unexpected_settle_error" } },
    { name: "unrecognized reason", status: 200, body: { success: false, errorReason: "portal_glitched_42" } },
    { name: "HTTP 502 with rejection reason", status: 502, body: { success: false, errorReason: "insufficient_funds" } },
    { name: "HTTP 504 JSON", status: 504, body: { success: false, errorReason: "gateway_timeout" } },
    { name: "empty object", status: 200, body: {} },
    { name: "JSON null", status: 200, body: null },
    { name: "JSON array", status: 200, body: [1, 2, 3] },
    { name: "rejection with transaction", status: 200, body: { success: false, errorReason: "insufficient_funds", transaction: "0xpendingtx" }, single: true },
    { name: "definite insufficient funds", status: 200, body: { success: false, errorReason: "insufficient_funds" }, rejected: true },
    ...(function () {
      const extra = [];
      for (const value of ["false", "true", 1]) {
        extra.push({ name: "non-boolean success " + JSON.stringify(value), status: 200, body: { success: value, errorReason: "settlement_pending", transaction: "0xstrict" } });
        extra.push({ name: "non-boolean success " + JSON.stringify(value) + " with rejection", status: 200, body: { success: value, errorReason: "insufficient_funds" } });
      }
      extra.push({ name: "invalid_nonce", status: 200, body: { success: false, errorReason: "invalid_nonce" } });
      for (const status of [408, 429]) {
        extra.push({ name: "HTTP " + status + " with rejection reason", status: status, body: { success: false, errorReason: "insufficient_funds" } });
      }
      extra.push({ name: "txHash", status: 500, body: { success: false, errorReason: "settlement_pending", txHash: "0xaliastx" } });
      extra.push({ name: "transaction_hash", status: 500, body: { success: false, errorReason: "settlement_pending", transaction_hash: "0xaliastx2" } });
      extra.push({ name: "rejection with txHash", status: 200, body: { success: false, errorReason: "insufficient_funds", txHash: "0xaliastx" } });
      extra.push({ name: "rejection with transaction_hash", status: 200, body: { success: false, errorReason: "insufficient_funds", transaction_hash: "0xaliastx2" } });
      return extra;
    })(),
    { name: "definite invalid payload", status: 400, body: { success: false, errorReason: "invalid_payload" }, rejected: true },
  ];

  for (const surface of ["HTTP", "MCP", "Store Check", "MCP Store Check"]) {
    for (const c of cases) {
      let settleCalls = 0;
      const fetchImpl = async (url) => {
        const u = String(url);
        if (u.includes("store-check.fly.dev/api/check")) return new Response(JSON.stringify(backendResult));
        if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xabc" }));
        if (u.endsWith("/settle")) {
          settleCalls++;
          return new Response(JSON.stringify(c.body), { status: c.status });
        }
        return new Response("{}");
      };
      const label = surface + ": " + c.name;
      try {
        resetFacilitatorSuccessCountsForTests();
        let status, body = {}, headers = {}, isError = true;
        if (surface === "HTTP") {
          const res = mkRes();
          await servePaid(tool, {
            method: "GET", url: tool.path + "?q=ok", headers: { "payment-signature": paymentHeader() }, query: { q: "ok" },
          }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
          ({ code: status, body, h: headers } = res);
        } else if (surface === "Store Check") {
          const res = mkRes();
          await storeCheck({
            method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers: { "payment-signature": paymentHeader() }, query: { domain: "mudwtr.com" },
          }, res, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
          ({ code: status, body, h: headers } = res);
        } else {
          const out = surface === "MCP"
            ? await mcpCall({ fetchImpl })
            : await callPaidTool("store_check", { domain: "mudwtr.com" }, mcpMeta, { fetch: fetchImpl, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
          body = out.structuredContent || {};
          status = body.http_status;
          isError = out.isError === true;
        }
        body = body || {};
        if (c.rejected) {
          const rejected = surface.includes("MCP")
            ? isError && body.error === c.body.errorReason && body.charged === undefined
            : status === 402 && body.error === c.body.errorReason;
          ok(settleCalls > 0 && rejected, label + " => definite rejection");
        } else {
          const passed = settleCalls > 0 && isError && status === 503
            && body.code === "facilitator_unavailable" && body.charged === "unknown"
            && typeof body.note === "string" && body.note.includes("do not re-sign")
            && body.retry_after === 60
            && body.accepts === undefined && headers["payment-required"] === undefined
            && (surface.includes("MCP") || headers["retry-after"] === "60")
            && !JSON.stringify(body).includes("paid-payload")
            && (!(c.body && (c.body.transaction || c.body.txHash || c.body.transaction_hash)) || body.transaction === (c.body.transaction || c.body.txHash || c.body.transaction_hash))
            && headers["payment-response"] === undefined
            && (!c.single || settleCalls === 1);
          ok(passed, label + " => 503 charged unknown, no new challenge" + (passed ? "" : " (got " + status + " " + JSON.stringify(body).slice(0, 300) + ", settle calls " + settleCalls + ")"));
        }
      } catch (e) {
        ok(false, label + " threw: " + e.message);
      }
    }
  }
}

{
  const oa = JSON.parse(fs.readFileSync(new URL("../public/openapi.json", import.meta.url), "utf8"));
  const charged = oa.components.schemas.ErrorResponse.properties.charged;
  ok(Array.isArray(charged.oneOf) && charged.oneOf.some((v) => v.type === "boolean")
    && charged.oneOf.some((v) => v.type === "string" && Array.isArray(v.enum) && v.enum.includes("unknown")),
    "OpenAPI: ErrorResponse.charged allows boolean or unknown");
  ok(oa.paths["/api/x402/source-search"].get.responses["503"].description.includes('charged: \"unknown\"'),
    "OpenAPI: Source Search 503 documents unknown settlement");
}

{const oa = JSON.parse(fs.readFileSync(new URL("../public/openapi.json", import.meta.url), "utf8"));
  const r = oa.paths["/api/x402-store-check"]?.get?.responses?.["503"];
  ok(Boolean(r && r.description.includes('charged: "unknown"; retry after 60')), "OpenAPI: Store Check 503 documents unknown settlement");
}

// --- Research List: pending, unknown and malformed settlement responses -------
{
  const researchList = (await import("../api/research-list.mjs")).default;
  const cases = [
    { name: "settlement_pending HTTP 500", status: 500, body: { success: false, errorReason: "settlement_pending", transaction: "0xresearchpending", network: BASE_CHAIN } },
    { name: "settlement_pending HTTP 200", status: 200, body: { success: false, errorReason: "settlement_pending", transaction: "0xresearchpending", network: BASE_CHAIN } },
    { name: "settlement_pending without transaction", status: 200, body: { success: false, errorReason: "settlement_pending" } },
    { name: "processing", status: 200, body: { success: false, errorReason: "processing" } },
    { name: "unexpected_settle_error", status: 200, body: { success: false, errorReason: "unexpected_settle_error" } },
    { name: "unknown reason", status: 200, body: { success: false, errorReason: "portal_glitched_42" } },
    { name: "facilitator fault", status: 200, body: { success: false, errorReason: "invalid_exact_evm_facilitator_insufficient_balance" } },
    { name: "HTTP 502 with rejection reason", status: 502, body: { success: false, errorReason: "insufficient_funds" } },
    { name: "HTTP 504 JSON", status: 504, body: { success: false, errorReason: "gateway_timeout" } },
    { name: "rejection with transaction", status: 200, body: { success: false, errorReason: "insufficient_funds", transaction: "0xresearchpending" } },
    { name: "empty object", status: 200, body: {} },
    { name: "JSON null", status: 200, body: null },
    { name: "JSON array", status: 200, body: [1, 2, 3] },
    { name: "JSON primitive", status: 200, body: "unexpected" },
    { name: "JSON boolean", status: 200, body: false },
    { name: "non-JSON", status: 502, raw: "<html>Bad Gateway</html>" },
    { name: "timeout", throws: true },
    { name: "response body read failure", bodyThrows: true },
    { name: "definite insufficient funds", status: 200, body: { success: false, errorReason: "insufficient_funds" }, rejected: true },
    ...(function () {
      const extra = [];
      for (const value of ["false", "true", 1]) {
        extra.push({ name: "non-boolean success " + JSON.stringify(value), status: 200, body: { success: value, errorReason: "settlement_pending", transaction: "0xstrict" } });
        extra.push({ name: "non-boolean success " + JSON.stringify(value) + " with rejection", status: 200, body: { success: value, errorReason: "insufficient_funds" } });
      }
      extra.push({ name: "invalid_nonce", status: 200, body: { success: false, errorReason: "invalid_nonce" } });
      for (const status of [408, 429]) {
        extra.push({ name: "HTTP " + status + " with rejection reason", status: status, body: { success: false, errorReason: "insufficient_funds" } });
      }
      extra.push({ name: "txHash", status: 500, body: { success: false, errorReason: "settlement_pending", txHash: "0xaliastx" } });
      extra.push({ name: "transaction_hash", status: 500, body: { success: false, errorReason: "settlement_pending", transaction_hash: "0xaliastx2" } });
      extra.push({ name: "rejection with txHash", status: 200, body: { success: false, errorReason: "insufficient_funds", txHash: "0xaliastx" } });
      extra.push({ name: "rejection with transaction_hash", status: 200, body: { success: false, errorReason: "insufficient_funds", transaction_hash: "0xaliastx2" } });
      return extra;
    })(),
    { name: "definite invalid payload", status: 400, body: { success: false, errorReason: "invalid_payload" }, rejected: true },
    { name: "success", status: 200, body: { success: true, transaction: "0x" + "1".repeat(64), network: BASE_CHAIN, payer: "0xpayer" }, success: true },
    { name: "verification rejected", status: 200, verifyRejected: true },
  ];

  const realFetch = globalThis.fetch;
  const oldWallet = process.env.SIPI_X402_PAY_TO_WALLET;
  const oldFacilitator = process.env.AGENTMAIL_X402_FACILITATOR;
  process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
  delete process.env.AGENTMAIL_X402_FACILITATOR;
  try {
    for (const c of cases) {
      let settleCalls = 0;
      globalThis.fetch = async (url) => {
        const u = String(url);
        if (u.endsWith("/verify")) {
          return new Response(JSON.stringify(c.verifyRejected ? { isValid: false, invalidReason: "insufficient_funds" } : { isValid: true, payer: "0xpayer" }));
        }
        if (u.endsWith("/settle")) {
          settleCalls++;
          if (c.throws) throw new Error("abort (settle timeout)");
          if (c.bodyThrows) return { status: 200, text: async () => { throw new Error("connection reset"); } };
          return new Response(c.raw !== undefined ? c.raw : JSON.stringify(c.body), { status: c.status });
        }
        return new Response("{}");
      };
      const res = mkRes();
      const label = "Research List: " + c.name;
      try {
        await researchList({
          method: "GET", url: "/api/research-list", headers: { "payment-signature": paymentHeader() }, query: {},
        }, res);
        const body = res.body || {};
        let passed;
        if (c.success) {
          passed = settleCalls === 1 && res.code === 200 && Boolean(body.sample)
            && body.paid && body.paid.amount === "50" && Boolean(res.h["payment-response"]);
        } else if (c.verifyRejected) {
          passed = settleCalls === 0 && res.code === 402 && body.error === "insufficient_funds";
        } else if (c.rejected) {
          passed = settleCalls === 1 && res.code === 402 && body.error === c.body.errorReason
            && body.charged === undefined && !body.sample;
        } else {
          passed = settleCalls === 1 && res.code === 503 && body.code === "facilitator_unavailable"
            && body.charged === "unknown" && body.retry_after === 60 && res.h["retry-after"] === "60"
            && typeof body.note === "string" && body.note.includes("do not re-sign")
            && body.accepts === undefined && res.h["payment-required"] === undefined
            && res.h["payment-response"] === undefined && !body.sample && !body.paid
            && (c.body && (c.body.transaction || c.body.txHash || c.body.transaction_hash) ? body.transaction === (c.body.transaction || c.body.txHash || c.body.transaction_hash) : body.transaction === undefined);
        }
        ok(Boolean(passed), label + (c.success ? " => 200" : c.rejected || c.verifyRejected ? " => 402" : " => 503 charged unknown, no new challenge")
          + (passed ? "" : " (got " + res.code + " " + JSON.stringify(body).slice(0, 250) + ")"));
      } catch (e) {
        ok(false, label + " threw: " + e.message);
      }
    }
  } finally {
    globalThis.fetch = realFetch;
    if (oldWallet === undefined) delete process.env.SIPI_X402_PAY_TO_WALLET;
    else process.env.SIPI_X402_PAY_TO_WALLET = oldWallet;
    if (oldFacilitator === undefined) delete process.env.AGENTMAIL_X402_FACILITATOR;
    else process.env.AGENTMAIL_X402_FACILITATOR = oldFacilitator;
  }
}

{
  const { handleRpc } = await import("../api/mcp-x402.mjs");
  for (const lite of [false, true]) {
    const out = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } }, {}, lite);
    const instructions = out && out.result && out.result.instructions || "";
    const sentence = instructions.split(/(?<=\.)\s+/).find((part) => part.includes('charged: "unknown"')) || "";
    ok(sentence.includes("do not retry the payment") && sentence.includes("check the settlement later"),
      "MCP initialize (" + (lite ? "lite" : "full") + "): explains charged unknown, do not retry payment, check later");
  }
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
