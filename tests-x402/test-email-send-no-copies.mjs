import "./fixtures/legacy-settlement-proof.mjs";
// Offline email-send regression: one recipient, no copies, content-free logs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { format } from "node:util";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
for (const k of Object.keys(process.env)) {
  if (/^(SOS_|SIPI_|X402_|TEMPO_|MPP_|STRIPE|XRPL|KV_|UPSTASH|RESEND_|EMAIL_SEND_|POSTHOG)/.test(k) || /RECEIPT|SIGNING|PRIVATE_KEY/.test(k)) delete process.env[k];
}
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
process.env.RESEND_API_KEY = "re_dummy_offline_test";

let clock = Date.now();
Date.now = () => clock;
const realSetTimeout = globalThis.setTimeout;
// Keep the logging timeout test short without changing the sequence of operations.
globalThis.setTimeout = (fn, ms = 0, ...args) => realSetTimeout(fn, ms >= 1000 ? 20 : ms, ...args);

const TX = "0x" + "ab".repeat(32);
const TO = "recipient-marker-7f3a@Recipient-Domain.example";
const SUBJECT = "subject-marker-8c2d";
const BODY = "body-marker-91ee private message";
const REPLY = "reply-marker-4b6c@reply-domain.example";
const MARKERS = [TO, TO.toLowerCase(), "recipient-marker-7f3a", SUBJECT, "body-marker-91ee", REPLY, "reply-marker-4b6c"]
  .flatMap(x => [x, encodeURIComponent(x)]);

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
let calls = [];
let unexpected = [];
let logs = [];
let mode = {};
const echo = [TO, SUBJECT, BODY, REPLY].join(" ");

async function mockFetch(input, init = {}) {
  const url = String(input instanceof Request ? input.url : input);
  let body = null;
  if (init.body) {
    try { body = JSON.parse(String(init.body)); } catch { body = String(init.body); }
  }
  calls.push({ url, method: init.method || "GET", body, headers: init.headers });
  if (url === "https://api.resend.com/emails") {
    if (mode.relay === "reject") return json({ message: "rejected " + echo }, 422);
    if (mode.relay === "unreachable") throw new Error("unreachable " + echo);
    if (mode.relay === "null") return json(null, 422);
    return json({ id: "email_test_id" }, 200);
  }
  if (url.endsWith("/verify")) return json({ isValid: true, payer: "0xabc" });
  if (url.endsWith("/settle")) {
    if (mode.settle === "fail") return json({ success: false, errorReason: "invalid_transaction_state", payer: "0xabc" });
    return json({ success: true, transaction: TX, network: "eip155:8453", payer: "0xabc" });
  }
  if (url.startsWith("https://db.example/")) {
    const relay = Array.isArray(body?.p_params) && body.p_params[0] === "/internal/email-relay";
    if (relay && mode.log === "http") return json({ message: echo }, 500);
    if (relay && mode.log === "throw") throw new Error(echo);
    if (relay && mode.log === "hang") return new Promise(() => {});
    return json([]);
  }
  if (url.includes("posthog.com")) return json({});
  unexpected.push(url);
  throw new Error("unexpected offline test request");
}
// Separate global mock so dependency-injected fetch is treated as a test stub.
globalThis.fetch = (...args) => mockFetch(...args);

const originalConsole = { ...Object.fromEntries(["log","info","warn","error","debug"].map(k => [k, console[k]])) };
function capture(...args) { logs.push(format(...args)); }
function startCapture() { for (const k of Object.keys(originalConsole)) console[k] = capture; }
function stopCapture() { Object.assign(console, originalConsole); }

startCapture();
const { emailSendTool } = await import("../api/_lib/x402tools/email-send.mjs");
const { servePaid } = await import("../api/_lib/x402-paid.mjs");
const { serveGenericPreview } = await import("../api/_lib/x402tools/preview.mjs");
const { callPaidTool, PAYMENT_META_KEY } = await import("../api/mcp-x402.mjs");
const { withEmailRelayLog, recordEmailDelivery, recordEmailPayment } = await import("../api/_lib/email-relay-log.mjs");
stopCapture();

const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
const mkRes = () => ({
  code: 0, statusCode: 0, h: {}, body: null,
  status(c) { this.code = c; this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
  end() { return this; },
  setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  getHeader(k) { return this.h[String(k).toLowerCase()]; },
});
let nonce = 1;
function payment() {
  const accepted = { scheme: "exact", network: "eip155:8453", amount: String(emailSendTool.priceAtomic), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO };
  const authorization = { from: "0xabc", to: PAYTO, value: accepted.amount, nonce: "0x" + (nonce++).toString(16).padStart(64, "0") };
  return { x402Version: 2, accepted, payload: { signature: "0x00", authorization } };
}
function env(extra = {}) {
  return {
    SIPI_X402_PAY_TO_WALLET: PAYTO,
    RESEND_API_KEY: "re_dummy_offline_test",
    SOS_SUPABASE_URL: "https://db.example",
    SOS_SUPABASE_KEY: "dummy-db",
    SOS_DB_KEY: "dummy-db-key",
    ...extra,
  };
}
function query(extra = {}) { return { to: TO, subject: SUBJECT, text: BODY, ...extra }; }

async function call(options = {}) {
  clock += 120_000;
  if (!options.keepMode) mode = options.mode || {};
  const q = { ...query(options.extra || {}), tool: "email-send" };
  const p = payment();
  const e = env(options.env || {});
  const deps = { fetch: mockFetch, lookup, env: e };
  if (options.mcp) {
    const out = await callPaidTool("email_send", query(options.extra || {}), { [PAYMENT_META_KEY]: p }, deps);
    return { mcp: out };
  }
  const res = mkRes();
  const headers = options.unpaid ? {} : { "payment-signature": Buffer.from(JSON.stringify(p)).toString("base64"), ...options.headers };
  await servePaid(options.tool || emailSendTool, {
    method: "GET", url: "/api/x402/email-send?" + new URLSearchParams(q), headers, query: q,
  }, res, deps);
  return { res };
}
const sends = () => calls.filter(c => c.url.includes("resend.com"));
const settlements = () => calls.filter(c => c.url.endsWith("/settle")).length;
const relayLogs = () => logs.filter(l => l.startsWith("[email-relay] {")).map(l => JSON.parse(l.slice("[email-relay] ".length)));
const stored = () => calls.filter(c => Array.isArray(c.body?.p_params) && c.body.p_params[0] === "/internal/email-relay").map(c => c.body);

function assertNoLeaks() {
  const otherTraffic = calls.filter(c => c.url !== "https://api.resend.com/emails");
  const hay = [logs.join("\n"), JSON.stringify(otherTraffic)].join("\n");
  for (const m of MARKERS) assert.equal(hay.includes(m), false, "log or non-delivery request leaked marker: " + m);
  assert.deepEqual(unexpected, []);
  for (const l of logs.filter(x => x.startsWith("[email-relay] "))) {
    const raw = l.slice("[email-relay] ".length);
    if (raw === "email_relay_log_failed") continue;
    const e = JSON.parse(raw);
    assert.deepEqual(Object.keys(e).sort(), ["correlation_id","event","payment_tx","recipient_domain","status","timestamp"]);
    assert.equal(e.recipient_domain, "recipient-domain.example");
    assert.equal(new Date(e.timestamp).toISOString(), e.timestamp);
    assert.match(e.correlation_id, /^[0-9a-f-]{36}$/);
  }
  for (const s of stored()) {
    assert.equal(s.p_query.replace(/\s+/g," ").trim(),
      "INSERT INTO public.call_log (route, http_status, billed, amount, network, tx_hash, payer_hash, marker, payment_header_present, payment_header_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)");
    const detail = JSON.parse(s.p_params[7]);
    assert.deepEqual(Object.keys(detail).sort(), ["correlation_id","recipient_domain","status"]);
    assert.equal(detail.recipient_domain, "recipient-domain.example");
    assert.equal(s.p_params[3], null);
    assert.equal(s.p_params[6], null);
  }
}
function assertSingleSend(reply = false) {
  assert.equal(sends().length, 1);
  const p = sends()[0].body;
  assert.deepEqual(p, {
    from: "Sipi Agent Relay <agent@sipiteno.com>",
    to: [TO], subject: SUBJECT, text: BODY,
    ...(reply ? { reply_to: REPLY } : {}),
  });
  assert.equal("bcc" in p, false);
  assert.equal("cc" in p, false);
  assert.equal(JSON.stringify(p).includes("sales@sipiteno.com"), false);
}
function assertEvents(delivery, paymentStatus, tx) {
  const e = relayLogs();
  assert.equal(e.length, 2, JSON.stringify(logs));
  assert.equal(e[0].event, "email_send");
  assert.equal(e[0].status, delivery);
  assert.equal(e[0].payment_tx, null);
  assert.equal(e[1].event, "email_settlement");
  assert.equal(e[1].status, paymentStatus);
  assert.equal(e[1].payment_tx, tx);
  assert.equal(e[0].correlation_id, e[1].correlation_id);
}

let passed = 0, failed = 0, ip = 0;
async function test(name, fn) {
  calls = []; unexpected = []; logs = []; mode = {};
  delete process.env.EMAIL_SEND_DAILY_CAP;
  process.env.RESEND_API_KEY = "re_dummy_offline_test";
  let error;
  startCapture();
  try { await fn(); await Promise.resolve(); assertNoLeaks(); } catch (e) { error = e; }
  finally { stopCapture(); }
  if (error) { failed++; console.log("FAIL", name, "-", error.stack || error); }
  else { passed++; console.log("PASS", name); }
}

await test("success sends only to the caller recipient and stores settled payment", async () => {
  const { res } = await call({ extra: { bcc: "sales@sipiteno.com", cc: "extra@example.net" } });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assertSingleSend();
  assert.equal(settlements(), 1);
  assert.equal("audit_bcc" in res.body, false);
  assert.match(res.body.note, /No copy is kept in the relay owner's mailbox/);
  assert.ok(res.body.note.includes("Our application logs hold only content-free delivery and payment metadata, but GET request parameters (recipient, subject, body) can appear in our hosting provider's request logs."));
  assertEvents("accepted", "settled", TX);
  assert.equal(stored().length, 2);
  assert.equal(stored()[1].p_params[5], TX);
});

await test("optional reply_to is preserved", async () => {
  const { res } = await call({ extra: { reply_to: REPLY } });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assertSingleSend(true);
});

await test("MCP invocation uses the same recipient and logging path", async () => {
  const { mcp } = await call({ mcp: true, extra: { reply_to: REPLY } });
  assert.notEqual(mcp.isError, true, JSON.stringify(mcp));
  assertSingleSend(true);
  assert.equal(settlements(), 1);
  assertEvents("accepted", "settled", TX);
  assert.equal(stored().length, 2);
});

for (const [relay, error] of [["reject","relay_rejected"],["unreachable","relay_unreachable"],["null","relay_rejected"]]) {
  await test(relay + " relay returns fixed error and does not charge", async () => {
    const { res } = await call({ mode: { relay }, extra: { reply_to: REPLY } });
    assert.equal(res.code, 502, JSON.stringify(res.body));
    assert.equal(res.body.error, error);
    assert.equal(res.body.details, error);
    assert.equal(res.body.charged, false);
    for (const m of [SUBJECT, "body-marker-91ee", TO, REPLY]) assert.equal(JSON.stringify(res.body).includes(m), false);
    assertSingleSend(true);
    assert.equal(settlements(), 0);
    assertEvents(error, "not_settled", null);
    assert.equal(stored().length, 2);
    assert.equal(stored()[1].p_params[5], null);
  });
}

await test("unexpected tool exception is redacted and logged as a fixed code", async () => {
  clock += 120_000;
  const f = async (url, init) => {
    if (String(url) === "https://api.resend.com/emails") {
      calls.push({ url: String(url), method: "POST", body: JSON.parse(init.body) });
      return { status: 200, json: async () => null };
    }
    return mockFetch(url, init);
  };
  const res = mkRes();
  await servePaid(emailSendTool, {
    method:"GET", url:"/api/x402/email-send", headers:{ "payment-signature": Buffer.from(JSON.stringify(payment())).toString("base64") }, query: query(),
  }, res, { fetch:f, lookup, env:env() });
  assert.equal(res.code, 502, JSON.stringify(res.body));
  assert.equal(res.body.details, "email_send_error");
  assert.equal(settlements(), 0);
  assertEvents("email_send_error", "not_settled", null);
});

await test("unconfirmed settlement records null transaction without resending", async () => {
  const { res } = await call({ mode: { settle: "fail" } });
  assert.notEqual(res.code, 200);
  assertSingleSend();
  assertEvents("accepted", "settlement_unconfirmed", null);
});

for (const log of ["http","throw","hang"]) {
  await test("logging failure (" + log + ") does not resend or charge twice", async () => {
    const { res } = await call({ mode: { log } });
    assert.equal(res.code, 200, JSON.stringify(res.body));
    assertSingleSend();
    assert.equal(settlements(), 1);
    assert.ok(logs.includes("[email-relay] email_relay_log_failed"), JSON.stringify(logs));
  });
}

await test("console logging failure does not resend", async () => {
  const saved = console.log;
  console.log = (...args) => {
    if (String(args[0]).startsWith("[email-relay]")) throw new Error(echo);
    capture(...args);
  };
  let res;
  try { ({ res } = await call()); } finally { console.log = saved; }
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assertSingleSend();
  assert.equal(settlements(), 1);
});

await test("limits and missing provider key are logged with fixed codes", async () => {
  delete process.env.RESEND_API_KEY;
  const missing = await call();
  assert.equal(missing.res.body.error, "backend_not_configured");
  assertEvents("backend_not_configured", "not_settled", null);
  process.env.RESEND_API_KEY = "re_dummy_offline_test";

  process.env.EMAIL_SEND_DAILY_CAP = "1";
  const capped = await call();
  assert.equal(capped.res.code, 429);
  assert.equal(capped.res.body.error, "daily_limit_reached");
  process.env.EMAIL_SEND_DAILY_CAP = "100";

  const ok = await call();
  assert.equal(ok.res.code, 200, JSON.stringify(ok.res.body));
  logs.length = 0;
  const res = mkRes();
  await servePaid(emailSendTool, {
    method:"GET", url:"/api/x402/email-send", headers:{ "payment-signature": Buffer.from(JSON.stringify(payment())).toString("base64") }, query:query(),
  }, res, { fetch:mockFetch, lookup, env:env() });
  assert.equal(res.code, 429);
  assert.equal(res.body.error, "cooldown");
  assertEvents("cooldown", "not_settled", null);
  assert.equal(sends().length, 1);
});

await test("invalid, spam and unpaid requests send nothing", async () => {
  for (const extra of [{ to:"not-an-email" }, { subject:"" }, { text:"act now" }, { reply_to:"bad" }]) {
    await call({ extra });
  }
  const { res } = await call({ unpaid:true });
  assert.equal(res.code, 402);
  assert.equal(String(res.body.accepts[0].amount), "10000");
  assert.equal(res.body.accepts[0].payTo, PAYTO);
  assert.equal(sends().length, 0);
  assert.equal(settlements(), 0);
  assert.equal(relayLogs().length, 0);
});

await test("preview is validate-only and sends nothing", async () => {
  for (const q of [query({ reply_to:REPLY }), query({ text:"act now" })]) {
    const res = mkRes();
    await serveGenericPreview(emailSendTool, { method:"GET", headers:{ "x-forwarded-for":"test-" + (++ip) }, query:q }, res, { fetch:mockFetch, lookup });
    assert.equal(res.body.preview, true);
    assert.equal(res.body.charged, false);
    if (res.code === 200) assert.match(res.body.decision, /validate-only/);
  }
  assert.equal(calls.length, 0);
  assert.equal(relayLogs().length, 0);
});

await test("concurrent requests keep their own payment transactions", async () => {
  const one = "0x" + "11".repeat(32);
  const two = "0x" + "22".repeat(32);
  await Promise.all([one, two].map(tx => withEmailRelayLog(emailSendTool, { fetch:mockFetch, env:env() }, async () => {
    recordEmailDelivery(TO, "accepted");
    await new Promise(r => setImmediate(r));
    recordEmailPayment({ billed:"paid", tx_hash:tx }, 200);
    recordEmailPayment({ billed:"paid", tx_hash:null }, 500);
  })));
  const done = relayLogs().filter(e => e.event === "email_settlement");
  assert.deepEqual(done.map(e => e.payment_tx).sort(), [one, two]);
  assert.equal(new Set(done.map(e => e.correlation_id)).size, 2);
});

await test("published descriptions and examples no longer mention a copy", async () => {
  const texts = [emailSendTool.description, JSON.stringify(emailSendTool.outputExample)];
  for (const f of ["public/.well-known/x402","public/.well-known/x402.json","public/openapi.json","public/x402-tools/email-send/index.html"]) {
    texts.push(readFileSync(new URL("../" + f, import.meta.url), "utf8"));
  }
  for (const t of texts) {
    assert.equal(/audit copy to|audit_bcc|copy to the sender/i.test(t), false);
    assert.equal(t.includes("No copy is kept in the relay owner's mailbox"), true);
    assert.equal(t.includes("only content-free delivery and payment metadata is logged"), false);
  }
  const full = [emailSendTool.description, emailSendTool.outputExample.note];
  for (const f of ["public/.well-known/x402", "public/.well-known/x402.json", "public/openapi.json", "public/x402-tools/email-send/index.html"]) {
    full.push(readFileSync(new URL("../" + f, import.meta.url), "utf8"));
  }
  for (const t of full) assert.ok(t.includes("Our application logs hold only content-free delivery and payment metadata, but GET request parameters (recipient, subject, body) can appear in our hosting provider's request logs."));
  const privacy = readFileSync(new URL("../src/pages/Privacy.tsx", import.meta.url), "utf8").replace(/&apos;/g, "'").replace(/\s+/g, " ");
  assert.match(privacy, /Resend, retains sent messages for 30 days/);
  assert.ok(privacy.includes("recipient's domain (not the full address), along with delivery and payment metadata"));
  assert.match(privacy, /can appear in Vercel's request logs/);
});

stopCapture();
console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
