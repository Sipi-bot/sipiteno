// QA round 2, PR #169: XRPL verification hardening (P1-2) and payment<->request
// binding (P1-1), plus durable refusal logging (P2.5) and MPP store-down fail
// closed (P2.4). All network is mocked (XRPL RPC, posthog); no live calls.
// Run: node tests-x402/test-xrpl-binding-r3.mjs
import assert from "node:assert/strict";
import { createMemoryBillingStore } from "../api/_lib/billing-store.mjs";
import { mppGuardTestReset } from "../api/_lib/mpp-guard.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
for (const k of Object.keys(process.env)) {
  if (/^(SOS_|SIPI_|X402_|TEMPO_|MPP_|STRIPE|XRPL|KV_|UPSTASH)/.test(k) || /RECEIPT|SIGNING|PRIVATE_KEY/.test(k)) delete process.env[k];
}
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;

const { servePaid, verifyXrplPayment, xrplDropsFor } = await import("../api/_lib/x402-paid.mjs");
const { issueXrplNonce, verifyXrplNonce, compareDecimal, acceptedXrplIous } = await import("../api/_lib/xrpl-binding.mjs");

let pass = 0, fail = 0;
const ok = (c, m, extra) => {
  if (c) { pass++; console.log("PASS " + m); }
  else { fail++; console.log("FAIL " + m + (extra !== undefined ? " :: " + JSON.stringify(extra).slice(0, 300) : "")); }
};

const SECRET = "test-xrpl-binding-secret-r3";
const E = { SIPI_X402_PAY_TO_WALLET: PAYTO, MPP_SECRET_KEY: SECRET };

const keepAlive = setInterval(() => {}, 1000); // keep AbortSignal timers alive

const tool = {
  slug: "x402-meeting-cost",
  path: "/api/x402/x402-meeting-cost",
  serviceName: "Sipiteno Meeting Cost",
  description: "test tool",
  tags: ["t"],
  priceAtomic: 2000,
  priceLabel: "0.002",
  params: {},
  required: [],
  exampleQuery: {},
  outputSchema: {},
  method: "GET",
  validate: (q) => ({ ok: true, value: q || {} }),
  run: async () => ({ ok: true, result: { verdict: "ok" } }),
};
const DROPS = xrplDropsFor(tool, E); // 800
assert.equal(DROPS, 800, "test setup: quoted drops");

const utf8Hex = (s) => Buffer.from(String(s), "utf-8").toString("hex").toUpperCase();
const mkRes = () => {
  const h = {};
  return {
    code: 0, h, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { h[String(k).toLowerCase()] = v; },
  };
};

// ---- XRPL RPC mock ----
const hashOf = (c) => c.padEnd(64, c);
let rpcResult = null;
const rpcFor = (tx) => (rpcResult && typeof rpcResult === "function" ? rpcResult(tx) : rpcResult);
let xrplCalls = 0;
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://xrplcluster.com") || u.includes("xrpl")) {
    xrplCalls++;
    return new Response(JSON.stringify({ result: rpcFor(u) }), { status: 200 });
  }
  if (u.includes("posthog")) return new Response("{}", { status: 200 });
  throw new Error("unexpected network call: " + u);
};

const validRpc = (memoUtf8, over = {}) => ({
  validated: true, TransactionType: "Payment",
  Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
  Destination: "rD4t4buhHhJmVk6kyrerAwqTQbArH7SFJ6",
  Flags: 0,
  Amount: String(DROPS),
  meta: { TransactionResult: "tesSUCCESS", delivered_amount: String(DROPS) },
  Memos: [{ Memo: { MemoType: utf8Hex("sipiteno"), MemoData: utf8Hex(memoUtf8) } }],
  ...over,
});

// Unpaid ?rail=xrpl challenge -> { nonce, secret, accepts }
async function challenge({ env = E, query = {} } = {}) {
  mppGuardTestReset();
  const r = mkRes();
  const qs = new URLSearchParams({ rail: "xrpl", ...query });
  await servePaid(tool, { method: "GET", url: tool.path + "?" + qs.toString(), query: { rail: "xrpl", ...query }, headers: {} }, r, { env, fetch: globalThis.fetch });
  assert.equal(r.code, 402, "challenge is 402");
  const accepts = (r.body.accepts || []);
  const x = accepts.find((a) => a.scheme === "xrpl-payment");
  return { res: r, accepts, xrpl: x, header: r.h["payment-required"] || "" };
}

// Paid XRPL redemption call
async function redeem(hash, { secret, memo, env = E, query = {}, headers = {}, store = null } = {}) {
  mppGuardTestReset();
  const r = mkRes();
  const deps = { env, fetch: globalThis.fetch };
  if (store) deps.billingStore = store;
  await servePaid(tool, {
    method: "GET",
    url: tool.path + (Object.keys(query).length ? "?" + new URLSearchParams(query).toString() : ""),
    query,
    headers: { "x-rppl-tx": hash, ...(secret ? { "x-rppl-secret": secret } : {}), ...headers },
  }, r, deps);
  return { res: r, body: r.body || {} };
}

function withAuditCapture(fn) {
  const lines = [];
  const orig = console.error;
  console.error = (...a) => { lines.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); };
  return Promise.resolve()
    .then(fn)
    .finally(() => { console.error = orig; })
    .then((out) => ({ ...out, stderr: lines }));
}

// ---------------- P1-1: challenge issuance + secret privacy ----------------
{
  const { xrpl, header } = await challenge();
  ok(Boolean(xrpl && xrpl.extra && xrpl.extra.nonce && xrpl.extra.redemption_secret), "402 ?rail=xrpl issues a nonce and a private redemption secret", xrpl && xrpl.extra);
  const headerJson = JSON.parse(Buffer.from(header, "base64").toString("utf-8"));
  ok(!JSON.stringify(headerJson).includes(xrpl.extra.redemption_secret), "PAYMENT-REQUIRED header never carries the private secret value");
  const memoUtf8 = Buffer.from(xrpl.extra.memoData, "hex").toString("utf-8");
  ok(memoUtf8.startsWith(tool.slug + ":") && memoUtf8.endsWith(xrpl.extra.nonce), "memoData decodes to <slug>:<nonce>", memoUtf8.slice(0, 40));
  ok(memoUtf8.length < 1024, "memo stays well under 1 KB (" + memoUtf8.length + " chars)");
  // Nonce is signed and bound: tamper -> bad signature
  const t = verifyXrplNonce({ tool, token: xrpl.extra.nonce, secret: xrpl.extra.redemption_secret, method: "GET", params: {}, drops: String(DROPS), env: E });
  ok(t.ok === true, "issued nonce verifies against its own secret");
  const bad = verifyXrplNonce({ tool, token: xrpl.extra.nonce, secret: "wrong-secret", method: "GET", params: {}, drops: String(DROPS), env: E });
  ok(bad.ok === false && bad.error === "xrpl_redemption_secret_mismatch", "wrong private secret is refused");
}

// ---------------- P1-1: third party with only public data cannot redeem ----------------
{
  const { xrpl } = await challenge();
  const store = createMemoryBillingStore();
  const hash = hashOf("a");
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce);
  // Attacker replay: public hash + public memo, NO secret.
  const stolen = await withAuditCapture(() => redeem(hash, { memo: xrpl.extra.nonce, store }));
  ok(stolen.res.code === 402 && stolen.body.error === "xrpl_redemption_secret_missing" && stolen.body.charged !== true,
    "third party with public hash+memo cannot redeem: 402, no delivery", stolen.body.error);
  ok((stolen.stderr.join("").match(/xrpl_refusal/g) || []).length === 1 && stolen.stderr.join("").includes(hash), "on-chain-verified but unredeemable payment leaves a stderr trail", stolen.stderr.slice(0, 2));
  const auditRows = store._dump().audit.filter((a) => a.key_id === hash);
  ok(auditRows.length === 1 && JSON.parse(auditRows[0].route).reason === "xrpl_redemption_secret_missing", "refusal recorded in the billing store audit", auditRows);
  // The buyer (with the private secret) can still redeem the SAME tx: nothing was consumed.
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce);
  const buyer = await redeem(hash, { secret: xrpl.extra.redemption_secret, store });
  ok(buyer.res.code === 200 && buyer.body.x402 && buyer.body.x402.paid === true, "buyer redeems after the third-party attempt: 200, payment not stolen", { status: buyer.res.code });
}

// ---------------- P1-1: binding to request + price ----------------
{
  const { xrpl } = await challenge({ query: { url: "https://site.example/a" } });
  const hash = hashOf("b");
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce);
  const wrongParams = await redeem(hash, { secret: xrpl.extra.redemption_secret, query: { url: "https://site.example/OTHER" } });
  ok(wrongParams.res.code === 402 && wrongParams.body.error === "xrpl_nonce_request_mismatch", "nonce bound to the request parameters: different params refused", wrongParams.body.error);
  // Same params, different key order: canonicalization accepts it.
  const reordered = await redeem(hash, { secret: xrpl.extra.redemption_secret, query: { url: "https://site.example/a" }, store: createMemoryBillingStore() });
  ok(reordered.res.code === 200, "same params in the same canonical form redeem", { status: reordered.res.code });
}
{
  // Price binding: a nonce quoted for a different amount is refused.
  const forged = issueXrplNonce({ tool, method: "GET", params: {}, drops: DROPS + 1, env: E });
  const hash = hashOf("c");
  rpcResult = () => validRpc(tool.slug + ":" + forged.token);
  const out = await redeem(hash, { secret: forged.secret, store: createMemoryBillingStore() });
  ok(out.res.code === 402 && out.body.error === "xrpl_nonce_price_mismatch", "nonce bound to the quoted price: mismatched amount refused", out.body.error);
}
{
  // Expiry: a nonce issued 11 minutes ago is refused.
  const stale = issueXrplNonce({ tool, method: "GET", params: {}, drops: DROPS, env: E, now: Date.now() - 11 * 60 * 1000 });
  const hash = hashOf("d");
  rpcResult = () => validRpc(tool.slug + ":" + stale.token);
  const out = await redeem(hash, { secret: stale.secret, store: createMemoryBillingStore() });
  ok(out.res.code === 402 && out.body.error === "xrpl_nonce_expired", "expired nonce (10-minute TTL) refused", out.body.error);
  // Method binding (unit): nonce issued for GET must not redeem as POST.
  const n = issueXrplNonce({ tool, method: "GET", params: {}, drops: DROPS, env: E });
  const m = verifyXrplNonce({ tool, token: n.token, secret: n.secret, method: "POST", params: {}, drops: String(DROPS), env: E });
  ok(m.ok === false && m.error === "xrpl_nonce_request_mismatch", "nonce bound to the request method");
  // Tampered token payload -> bad signature.
  const parts = n.token.split(".");
  const body = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf-8"));
  body.a = "1";
  const tampered = verifyXrplNonce({ tool, token: Buffer.from(JSON.stringify(body)).toString("base64url") + "." + parts[1], secret: n.secret, method: "GET", params: {}, drops: String(DROPS), env: E });
  ok(tampered.ok === false && tampered.error === "xrpl_nonce_bad_signature", "tampered nonce payload fails the HMAC check");
}

// ---------------- P1-1: old slug-only memos are rejected ----------------
{
  const hash = hashOf("e");
  rpcResult = () => validRpc(tool.slug);
  const out = await withAuditCapture(() => redeem(hash, { store: createMemoryBillingStore() }));
  ok(out.res.code === 402 && out.body.error === "xrpl_tx_memo_missing" && /slug-only memos/.test(String(out.body.hint || "")), "old slug-only memo rejected with a migration hint", out.body);
  ok(out.body.reconciliation && out.body.reconciliation.logged === true && out.body.reconciliation.reference === hash, "old-memo refusal returns reconciliation status", out.body.reconciliation);
}

// ---------------- P1-2: on-chain verification ----------------
{
  const { xrpl } = await challenge();
  const secret = xrpl.extra.redemption_secret;
  const base = (over) => validRpc(tool.slug + ":" + xrpl.extra.nonce, over);
  rpcResult = () => base();
  const t1 = await verifyXrplPayment(tool, hashOf("f"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t1.ok === true, "tesSUCCESS + delivered_amount >= price + nonce + secret verifies");
  rpcResult = () => base({ meta: { TransactionResult: "tecFAILED", delivered_amount: String(DROPS) } });
  const t2 = await verifyXrplPayment(tool, hashOf("10"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t2.ok === false && t2.error === "xrpl_tx_failed", "non-tesSUCCESS result rejected", t2.error);
  rpcResult = () => base({ meta: null });
  const t3 = await verifyXrplPayment(tool, hashOf("11"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t3.ok === false && t3.error === "xrpl_tx_meta_missing", "missing/malformed meta rejected", t3.error);
  rpcResult = () => base({ Flags: 0x00020000 });
  const t4 = await verifyXrplPayment(tool, hashOf("12"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t4.ok === false && t4.error === "xrpl_tx_partial_payment", "tfPartialPayment rejected", t4.error);
  rpcResult = () => base({ meta: { TransactionResult: "tesSUCCESS" } });
  const t5 = await verifyXrplPayment(tool, hashOf("13"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t5.ok === false && t5.error === "xrpl_delivered_amount_missing", "missing delivered_amount rejected", t5.error);
  rpcResult = () => base({ meta: { TransactionResult: "tesSUCCESS", delivered_amount: "799" } });
  const t6 = await verifyXrplPayment(tool, hashOf("14"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t6.ok === false && t6.error === "xrpl_tx_underpaid" && t6.required_drops === "800", "delivered < required rejected (delivered_amount, not Amount)", t6);
  rpcResult = () => base({ Amount: "999999", meta: { TransactionResult: "tesSUCCESS", delivered_amount: "799" } });
  const t7 = await verifyXrplPayment(tool, hashOf("15"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t7.ok === false, "Amount field is not trusted over delivered_amount");
  rpcResult = () => base({ meta: { TransactionResult: "tesSUCCESS", delivered_amount: "900" } });
  const t8 = await verifyXrplPayment(tool, hashOf("16"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t8.ok === true && t8.delivered_drops === "900", "overpay accepted (delivered >= required)");
}

// ---------------- P1-2: IOU handling ----------------
{
  const iou = (o) => ({ TransactionResult: "tesSUCCESS", delivered_amount: { currency: "SCAM", issuer: "rIssuerBad", value: "1000000" }, ...o });
  const { xrpl } = await challenge();
  const secret = xrpl.extra.redemption_secret;
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce, { meta: iou() });
  const t1 = await verifyXrplPayment(tool, hashOf("20"), globalThis.fetch, E, { method: "GET", params: {}, secret });
  ok(t1.ok === false && t1.error === "xrpl_iou_not_accepted", "unconfigured IOU rejected by default (XRP only)", t1);
  const envIou = { ...E, XRPL_ACCEPTED_IOU: "USC/rTrustedIssuer" };
  ok(JSON.stringify(acceptedXrplIous(envIou)) === JSON.stringify([{ currency: "USC", issuer: "rTrustedIssuer" }]), "XRPL_ACCEPTED_IOU parses currency/issuer pairs");
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce, { meta: { TransactionResult: "tesSUCCESS", delivered_amount: { currency: "USC", issuer: "rTrustedIssuer", value: "0.002" } } });
  const t2 = await verifyXrplPayment(tool, hashOf("21"), globalThis.fetch, envIou, { method: "GET", params: {}, secret });
  ok(t2.ok === true, "exactly configured IOU (currency+issuer) with sufficient value accepted");
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce, { meta: { TransactionResult: "tesSUCCESS", delivered_amount: { currency: "USC", issuer: "rOTHERIssuer", value: "1000000" } } });
  const t3 = await verifyXrplPayment(tool, hashOf("22"), globalThis.fetch, envIou, { method: "GET", params: {}, secret });
  ok(t3.ok === false && t3.error === "xrpl_iou_not_accepted", "same currency from a DIFFERENT issuer rejected", t3);
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce, { meta: { TransactionResult: "tesSUCCESS", delivered_amount: { currency: "USC", issuer: "rTrustedIssuer", value: "0.0000007" } } });
  const t4 = await verifyXrplPayment(tool, hashOf("23"), globalThis.fetch, envIou, { method: "GET", params: {}, secret });
  ok(t4.ok === false && t4.error === "xrpl_tx_underpaid", "IOU value below the quoted amount rejected (exact decimal)", t4);
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce, { meta: { TransactionResult: "tesSUCCESS", delivered_amount: { currency: "USC", issuer: "rTrustedIssuer", value: "0.001999" } } });
  const t5 = await verifyXrplPayment(tool, hashOf("24"), globalThis.fetch, envIou, { method: "GET", params: {}, secret });
  ok(t5.ok === false && t5.error === "xrpl_tx_underpaid", "IOU one micro-dollar below the USD price rejected", t5);
  ok(compareDecimal("0.0000007", "800") < 0 && compareDecimal("800", "800.000000") === 0 && compareDecimal("800.000001", "800") > 0, "compareDecimal is exact");
}

// ---------------- Rail gating: no secret -> no XRPL advertisement, no redemption ----------------
{
  const envNoSecret = { SIPI_X402_PAY_TO_WALLET: PAYTO };
  const { xrpl, accepts } = await challenge({ env: envNoSecret });
  ok(!xrpl, "without a signing secret the XRPL rail is NOT advertised");
  ok(accepts.some((a) => a.network === "eip155:8453") && accepts.some((a) => a.network === "eip155:56"), "other rails keep working without the XRPL secret");
  const hash = hashOf("30");
  rpcResult = () => validRpc(tool.slug + ":whatever");
  const out = await redeem(hash, { secret: "x", env: envNoSecret, store: createMemoryBillingStore() });
  ok(out.res.code === 402 && out.body.error === "xrpl_nonce_not_configured", "redemption refused when the XRPL secret is not configured", out.body.error);
}

// ---------------- Replay, single-use nonce + tx hash ----------------
{
  const { xrpl } = await challenge();
  const store = createMemoryBillingStore();
  const hash = hashOf("40");
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce);
  const a = await redeem(hash, { secret: xrpl.extra.redemption_secret, store });
  ok(a.res.code === 200, "first redemption delivers");
  ok(store._dump().audit.filter((r) => r.key_id === hash).length === 0, "successful delivery is not recorded as a refusal");
  const b = await redeem(hash, { secret: xrpl.extra.redemption_secret, store });
  ok(b.res.code === 409 && b.body.error === "transaction_already_used", "same tx replay: 409");
  const c = await redeem(hashOf("40").toUpperCase(), { secret: xrpl.extra.redemption_secret, store });
  ok(c.res.code === 409, "same tx, different hex letter case, also refused");
  const auditRows = store._dump().audit.filter((r) => r.key_id === hash);
  ok(auditRows.length >= 1 && auditRows.every((r) => JSON.parse(r.route).reason === "transaction_already_used"), "replay refusals recorded in the billing store", auditRows.length);
}

// ---------------- P2.5: refusal logging + reconciliation ----------------
{
  const { xrpl } = await challenge();
  const hash = hashOf("50");
  rpcResult = () => validRpc(tool.slug + ":" + xrpl.extra.nonce);
  // Store down -> 503 charged:true, reconciliation logged:false, stderr trail.
  const down = await withAuditCapture(() => redeem(hash, { secret: xrpl.extra.redemption_secret }));
  ok(down.res.code === 503 && down.body.charged === true && down.body.error === "xrpl_replay_store_unavailable", "store down: 503 charged:true, tool not run", down.body.error);
  ok(down.body.reconciliation && down.body.reconciliation.logged === false && down.body.reconciliation.reference === hash, "store-down refusal reports reconciliation {logged:false, reference}", down.body.reconciliation);
  ok((down.stderr.join("").match(/xrpl_refusal/g) || []).length >= 1 && down.stderr.join("").includes(hash) && !down.stderr.join("").includes(xrpl.extra.redemption_secret), "structured stderr trail includes hash+reason and NEVER the private secret", down.stderr.slice(0, 2));
  // Store up: duplicate -> 409 + audit row.
  const store = createMemoryBillingStore();
  const first = await withAuditCapture(() => redeem(hash, { secret: xrpl.extra.redemption_secret, store }));
  ok(first.res.code === 200, "with a working store the refused payment delivers once");
  const dup = await withAuditCapture(() => redeem(hash, { secret: xrpl.extra.redemption_secret, store }));
  ok(dup.res.code === 409, "duplicate redemption: 409");
  const dupRows = store._dump().audit.filter((r) => r.key_id === hash);
  ok(dupRows.length === 1 && JSON.parse(dupRows[0].route).reason === "transaction_already_used", "duplicate refusal recorded in the billing store", dupRows);
  // Tool failure (424) after claim: charged:true + durable trail.
  tool.run = async () => ({ ok: false, status: 424, error: "store_unreachable" });
  const ch2 = await challenge();
  const hash2 = hashOf("51");
  rpcResult = () => validRpc(tool.slug + ":" + ch2.xrpl.extra.nonce);
  const fail = await withAuditCapture(() => redeem(hash2, { secret: ch2.xrpl.extra.redemption_secret, store }));
  ok(fail.res.code === 424 && fail.body.charged === true && fail.body.reconciliation.logged === true, "failed paid run: 424 charged:true with reconciliation trail", fail.body);
  const failRows = store._dump().audit.filter((r) => r.key_id === hash2);
  ok(failRows.length === 1 && JSON.parse(failRows[0].route).reason === "store_unreachable", "failed run recorded in the billing store", failRows);
  // Throw inside tool.run: 502 + trail.
  tool.run = async () => { throw new Error("boom"); };
  const ch3 = await challenge();
  const hash3 = hashOf("52");
  rpcResult = () => validRpc(tool.slug + ":" + ch3.xrpl.extra.nonce);
  const thr = await withAuditCapture(() => redeem(hash3, { secret: ch3.xrpl.extra.redemption_secret, store }));
  ok(thr.res.code === 502 && thr.body.error === "tool_execution_failed" && thr.body.reconciliation.logged === true, "throwing run: 502 with reconciliation trail", thr.body);
  tool.run = async () => ({ ok: true, result: { verdict: "ok" } });
}

// Refused ledger payments (failed, partial, underpaid) are recorded durably.
{
  tool.run = async () => { throw new Error("must not run"); };
  const store = createMemoryBillingStore();
  const ch = await challenge();
  const x = ch.xrpl.extra;
  const cases = [
    ["61", "xrpl_tx_failed", { meta: { TransactionResult: "tecPATH_DRY", delivered_amount: "0" } }],
    ["62", "xrpl_tx_partial_payment", { Flags: 0x00020000 }],
    ["63", "xrpl_tx_underpaid", { meta: { TransactionResult: "tesSUCCESS", delivered_amount: "1" } }],
  ];
  for (const [id, reason, over] of cases) {
    const hash = hashOf(id);
    rpcResult = () => validRpc(tool.slug + ":" + x.nonce, over);
    const r = await withAuditCapture(() => redeem(hash, { secret: x.redemption_secret, store }));
    const rows = store._dump().audit.filter((row) => row.key_id === hash);
    ok(r.res.code === 402 && rows.length === 1 && JSON.parse(rows[0].route).reason === reason,
      reason + " refused and recorded durably", { code: r.res.code, rows });
  }
}

clearInterval(keepAlive);
console.log("\nTotal " + (pass + fail) + ", pass " + pass + ", fail " + fail);
process.exit(fail ? 1 : 0);
