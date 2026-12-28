// Referral headers, Ed25519 receipts, partner summary, scoreboard normalize,
// and Macaroon GET-only batch against a local mock. No third-party probes.
import crypto from "node:crypto";
import http from "node:http";
import { parseReferral, sanitizeReferral } from "../api/_lib/referral.mjs";
import { signReceipt, verifyReceipt, wellKnownKeyBody, loadSigningKey } from "../api/_lib/receipts.mjs";
import { resetMemoryAttribution, memoryAttributionEvents, memoryReceiptLog } from "../api/_lib/attribution.mjs";
import receiptKey from "../api/receipt-key.mjs";
import verifyHandler from "../api/receipts/verify.mjs";
import partnerHandler from "../api/partner/attribution.mjs";
import { normalizeScoreboard } from "../api/scoreboard.mjs";
import handler from "../api/x402/[tool].mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import { parseArgs, runBatch } from "../scripts/macaroon-validation-batch.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) console.error(`::error::test-referral-receipts-scoreboard.mjs FAIL: ${m}`); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
  };
}

function testKeyPem() {
  const { privateKey } = crypto.generateKeyPairSync("ed25519");
  return privateKey.export({ type: "pkcs8", format: "pem" });
}

ok(PAID.length >= 673, `PAID registry has not shrunk below 673 (got ${PAID.length})`);
ok(toolList().length === PAID.length + 1, `MCP tools = PAID + 1 (got ${toolList().length})`);

ok(sanitizeReferral("macaroon-network") === "macaroon-network", "valid referral accepted");
ok(sanitizeReferral("PaidByBots") === "paidbybots", "referral lowercased");
ok(sanitizeReferral("BAD VALUE") === null, "invalid referral ignored");
ok(sanitizeReferral("x") === null, "too-short referral ignored");
ok(parseReferral({ headers: { "x-sipi-referral": "macaroon-network", "x-referrer": "paidbybots" } }) === "macaroon-network", "canonical header wins");
ok(parseReferral({ headers: { "x-referrer": "services4agents" } }) === "services4agents", "alias header accepted");
ok(parseReferral({ headers: { "x-sipi-referral": "nope!" } }) === null, "invalid header does not throw");

{
  const pem = testKeyPem();
  const env = { RECEIPT_SIGNING_KEY: pem };
  ok(Boolean(loadSigningKey(env)), "PEM signing key loads");
  ok(loadSigningKey({}) === null, "unset key is fail-closed");
  const signed = signReceipt({
    receipt_id: "rcpt_test",
    issued_at: "2026-12-24T22:00:00Z",
    endpoint: "/api/x402/preflight",
    referrer: "macaroon-network",
    rail: "base-usdc",
    tx_hash: "0xabc",
    amount_usd: "0.005",
    decision: "pass",
    payload_sha256: "ab".repeat(32),
  }, env);
  ok(signed && signed.sig_b64, "receipt signs when key is set");
  ok(verifyReceipt(signed, env).ok === true, "sign + verify roundtrip");
  ok(verifyReceipt({ ...signed, amount_usd: "9" }, env).ok === false, "tampered receipt fails verify");
  ok(signReceipt({ receipt_id: "x" }, {}) === null, "sign omitted when key unset");
  const wk = wellKnownKeyBody(env);
  ok(wk.configured === true && wk.jwk.crv === "Ed25519" && wk.public_key_b64, "well-known body has JWK and raw base64");
}

{
  const res = mkRes();
  receiptKey({ method: "GET", headers: {} }, res, { env: {} });
  ok(res.code === 503 && res.body.error === "receipts_not_configured", "well-known 503 when key unset");
  const pem = testKeyPem();
  const res2 = mkRes();
  receiptKey({ method: "GET", headers: {} }, res2, { env: { RECEIPT_SIGNING_KEY: pem } });
  ok(res2.code === 200 && res2.body.kid === "sipi-ed25519-2026-12", "well-known publishes key when configured");
}

{
  const pem = testKeyPem();
  const env = { RECEIPT_SIGNING_KEY: pem };
  const signed = signReceipt({
    receipt_id: "rcpt_verify",
    issued_at: "2026-12-24T22:00:00Z",
    endpoint: "/api/x402/iban-check",
    referrer: null,
    rail: "base-usdc",
    tx_hash: "0x1",
    amount_usd: "0.002",
    decision: "pass",
    payload_sha256: "cd".repeat(32),
  }, env);
  const res = mkRes();
  await verifyHandler({ method: "POST", headers: {}, body: { receipt: signed } }, res, { env });
  ok(res.code === 200 && res.body.ok === true, "public verify accepts a valid receipt");
  const bad = mkRes();
  await verifyHandler({ method: "POST", headers: {}, body: { receipt: { ...signed, rail: "bsc-usdc" } } }, bad, { env });
  ok(bad.code === 400 && bad.body.ok === false, "public verify rejects a tampered receipt");
  const unset = mkRes();
  await verifyHandler({ method: "POST", headers: {}, body: { receipt: signed } }, unset, { env: {} });
  ok(unset.code === 503, "verify fail-closed without signing key");
}

function facilitatorFetch() {
  return async (u) => {
    const url = String(u);
    if (url.includes("facilitator") || url.includes("/platform/v2/x402/") || url.includes("/verify") || url.includes("/settle")) {
      return new Response(JSON.stringify({ isValid: true, success: true, transaction: "0xtesttx", payer: "0xabc", network: "eip155:8453" }));
    }
    return new Response("{}", { status: 200 });
  };
}

async function callPaid(headers, env) {
  const res = mkRes();
  await handler(
    {
      method: "GET",
      headers: { "x-payment": Buffer.from(JSON.stringify({ x402Version: 2, payload: {} })).toString("base64"), ...headers },
      query: { tool: "iban-check", iban: "GB29NWBK60161331926819" },
    },
    res,
    { fetch: facilitatorFetch(), env },
  );
  return res;
}

{
  resetMemoryAttribution();
  const unpaid = mkRes();
  await handler(
    { method: "GET", headers: {}, query: { tool: "iban-check", iban: "GB29NWBK60161331926819" } },
    unpaid,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } },
  );
  ok(unpaid.code === 402 && unpaid.body.x402Version === 2, "unpaid call still 402");
  ok(!unpaid.body._receipt, "402 challenge has no receipt");

  const noKey = await callPaid({ "x-sipi-referral": "macaroon-network" }, { SIPI_X402_PAY_TO_WALLET: PAYTO });
  ok(noKey.code === 200 && noKey.body.valid === true, "paid call succeeds without signing key");
  ok(!noKey.body._receipt, "receipt omitted when RECEIPT_SIGNING_KEY unset");

  const pem = testKeyPem();
  resetMemoryAttribution();
  const paid = await callPaid(
    { "x-sipi-referral": "macaroon-network" },
    { SIPI_X402_PAY_TO_WALLET: PAYTO, RECEIPT_SIGNING_KEY: pem },
  );
  ok(paid.code === 200 && paid.body._receipt && paid.body._receipt.referrer === "macaroon-network", "paid call attaches signed receipt");
  ok(paid.h["x-sipi-receipt-sig"] === paid.body._receipt.sig_b64, "receipt signature header matches body");
  ok(verifyReceipt(paid.body._receipt, { RECEIPT_SIGNING_KEY: pem }).ok === true, "paid receipt verifies");
  const events = memoryAttributionEvents();
  ok(events.some((e) => e.referrer === "macaroon-network" && e.endpoint === "/api/x402/iban-check"), "attribution logged");
  const logs = memoryReceiptLog();
  ok(logs.length >= 1 && !JSON.stringify(logs).includes("sipi_") && !JSON.stringify(logs).includes("BEGIN"), "receipt log has no secrets");
  ok(!JSON.stringify(logs).includes("0xabc"), "receipt log omits payer wallet");

  const invalidRef = await callPaid(
    { "x-sipi-referral": "NOT VALID" },
    { SIPI_X402_PAY_TO_WALLET: PAYTO, RECEIPT_SIGNING_KEY: pem },
  );
  ok(invalidRef.code === 200 && invalidRef.body._receipt.referrer === null, "invalid referral ignored on paid call");
}

{
  resetMemoryAttribution();
  const pem = testKeyPem();
  await callPaid(
    { "x-referrer": "paidbybots" },
    { SIPI_X402_PAY_TO_WALLET: PAYTO, RECEIPT_SIGNING_KEY: pem },
  );
  const month = new Date().toISOString().slice(0, 7);
  const unauth = mkRes();
  await partnerHandler(
    { method: "GET", headers: {}, query: { partner: "paidbybots", month } },
    unauth,
    { env: { PARTNER_REPORT_TOKENS: JSON.stringify({ paidbybots: "tok_test" }) } },
  );
  ok(unauth.code === 401, "partner summary requires bearer token");
  const authed = mkRes();
  await partnerHandler(
    { method: "GET", headers: { authorization: "Bearer tok_test" }, query: { partner: "paidbybots", month } },
    authed,
    { env: { PARTNER_REPORT_TOKENS: JSON.stringify({ paidbybots: "tok_test" }) } },
  );
  ok(authed.code === 200 && authed.body.verified_paid_calls >= 1 && authed.body.rev_share_pct === 15, "partner summary returns verified totals");
}

{
  const empty = normalizeScoreboard({ pbb: null, stats: null, pbbError: "down", statsError: "down", fetchedAt: "2026-12-24T00:00:00Z" });
  ok(empty.kpis.verified_live_402s === null && empty.kpis.organic_sellers === null, "missing scoreboard fields stay null");
  const live = normalizeScoreboard({
    fetchedAt: "2026-12-24T00:00:00Z",
    pbb: { listings: { total: 10, verified402: 4 }, killRules: { distinctQueryIps: 3, claimedListings: 2 } },
    stats: { methodologyVersion: "2026-07-01.v1", snapshot: { sellers: 100, organicSellers: 5, volumeUsd: 200, organicVolumeUsd: 150, medianSellerRevenueUsd: 0.1, facilitatorShare: [{ facilitator: "coinbase", volumeUsd: 150, share: 0.75 }] }, series: [{ date: "2026-12-01", transactions: 1, volumeUsd: 2 }] },
  });
  ok(live.kpis.verified_share === 0.4 && live.kpis.wash_share === 0.25, "scoreboard computes shares only from present fields");
}

{
  const args = parseArgs(["--limit", "25", "--out", "/tmp/x.json"]);
  ok(args.limit === 25, "macaroon script parses --limit");
  const src = await import("node:fs").then((fs) => fs.readFileSync(new URL("../scripts/macaroon-validation-batch.mjs", import.meta.url), "utf8"));
  ok(!/\bmethod:\s*["']POST["']/.test(src) && !/\bmethod:\s*["']PUT["']/.test(src), "macaroon script source has no POST/PUT");

  const server = http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405); res.end("no"); return;
    }
    if (req.url === "/.well-known/x402") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ resources: [{ url: "http://127.0.0.1/paid" }] }));
      return;
    }
    if (req.url === "/paid") {
      res.writeHead(402, { "content-type": "application/json" });
      res.end(JSON.stringify({ x402Version: 2, accepts: [{ network: "eip155:8453", payTo: "0x1", amount: "1000" }] }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, routes: ["/paid"] }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const report = await runBatch({ seeds: [`http://127.0.0.1:${port}/`], limit: 25 });
  server.close();
  ok(report.checks_run === 25, "macaroon dry-run honors limit 25");
  ok(report.post_calls === 0 && report.payment_calls === 0, "macaroon report records zero POST/payment calls");
  ok(report.methods_used.every((m) => m === "GET" || m === "HEAD"), "macaroon batch uses GET/HEAD only");
  ok(Array.isArray(report.checks) && report.checks[0].url && "latency_ms" in report.checks[0], "macaroon JSON has per-check fields");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
