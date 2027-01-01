// Regression tests for ownership-gated HEAD and %2F probes on /x402-api-check.
// No real network: global fetch and DNS lookup are mocked.
import assert from "node:assert/strict";
import dns from "node:dns";

dns.promises.lookup = async (host) => {
  if (host === "private.test") return [{ address: "10.0.0.5", family: 4 }];
  return [{ address: "93.184.216.34", family: 4 }];
};

const handler = (await import("../api/x402-api-check.mjs")).default;
const { _resetProbeRateLimit, encodedSlashUrl } = await import("../api/_lib/api-check-bypass-probes.mjs");

let pass = 0;
const ok = (c, n) => { assert.ok(c, "FAIL " + n); pass++; console.log("PASS", n); };

const TOKEN = "owner-token-abc123";
const calls = [];
let mode = "safe";
let ownership = "match";

function resp(status, body, headers = {}) {
  return new Response(body, { status, headers });
}

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = (init.method || "GET").toUpperCase();
  calls.push({ url: u, method, headers: init.headers || {} });
  if (u.includes("/.well-known/x402-api-check-ownership.txt")) {
    if (ownership === "match") return resp(200, TOKEN + "\n", { "content-type": "text/plain" });
    if (ownership === "wrong") return resp(200, "someone-elses-token-999", { "content-type": "text/plain" });
    if (ownership === "redirect") return resp(302, "", { location: "https://evil.example/.well-known/x402-api-check-ownership.txt" });
    return resp(404, "nope");
  }
  const paid402 = () => resp(402, JSON.stringify({ x402Version: 1, accepts: [{ payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2", maxAmountRequired: "10000", network: "base" }] }), { "content-type": "application/json" });
  const isEncoded = u.includes("%2F");
  if (mode === "vulnerable") {
    if (method === "HEAD") return resp(200, null, { "content-type": "application/json" });
    if (isEncoded) return resp(200, "SECRET-PAID-BODY-CONTENT", { "content-type": "application/json" });
    return paid402();
  }
  if (mode === "head-only") {
    if (method === "HEAD") return resp(204, null);
    if (isEncoded) return paid402();
    return paid402();
  }
  if (mode === "encoded-empty-200") {
    if (method === "HEAD") return resp(405, null);
    if (isEncoded) return resp(200, "", { "content-type": "application/json" });
    return paid402();
  }
  // safe
  if (method === "HEAD") return resp(405, null);
  return paid402();
};
(await import("../api/_lib/ssrf-pinned-fetch.mjs")).setPinnedFetchForTests((url, init) => globalThis.fetch(url, init));

function mockRes() {
  const r = { statusCode: 200, headers: {}, body: null };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  return r;
}

async function call(qs, ip = "203.0.113.1") {
  const res = mockRes();
  await handler({ url: "/api/x402-api-check?" + qs, headers: { "x-forwarded-for": ip }, method: "GET" }, res);
  return res;
}

const logs = [];
const origLog = console.log;
console.log = (...a) => { if (String(a[0]).startsWith("[x402-api-check-probes]")) logs.push(String(a[0])); else origLog(...a); };

// encoded slash helper
ok(encodedSlashUrl("https://acme.dev/api/premium") === "https://acme.dev/api%2Fpremium", "%2F replaces last slash");
ok(encodedSlashUrl("https://acme.dev/premium") === null, "no inner slash -> not applicable");

// 1. no ownership token: probes skipped, terms check unchanged, no probe requests
calls.length = 0; mode = "vulnerable";
let r = await call("url=https://acme.dev/api/premium");
ok(r.statusCode === 200, "no token -> 200");
ok(r.body.bypass_probes.status === "skipped_no_ownership", "no token -> skipped_no_ownership");
ok(/ownership_token/.test(r.body.bypass_probes.how_to_prove_ownership), "explains how to prove ownership");
ok(r.body.verdict === "x402_ready" && r.body.signals_passed === 4, "terms check still graded");
ok(calls.length === 1 && calls[0].method === "GET" && !calls[0].url.includes("%2F"), "no token -> only the one terms GET, got " + JSON.stringify(calls.map(c => c.method + " " + c.url)));

// 2. wrong ownership file: skipped, no probes
calls.length = 0; ownership = "wrong";
r = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN);
ok(r.body.bypass_probes.status === "skipped_no_ownership" && r.body.bypass_probes.ownership_verified === false, "mismatched token -> skipped");
ok(!calls.some(c => c.method === "HEAD" || c.url.includes("%2F")), "mismatch -> no HEAD or %2F request");

// 3. missing file
calls.length = 0; ownership = "missing";
r = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN);
ok(r.body.bypass_probes.status === "skipped_no_ownership", "missing file -> skipped");
ok(!calls.some(c => c.method === "HEAD" || c.url.includes("%2F")), "missing file -> no probes");

// 4. redirecting ownership file is not followed
calls.length = 0; ownership = "redirect";
r = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN);
ok(r.body.bypass_probes.status === "skipped_no_ownership", "redirected ownership file -> skipped");
ok(!calls.some(c => c.url.startsWith("https://evil.example")), "ownership redirect not followed");

// 5. short/invalid token
calls.length = 0; ownership = "match";
r = await call("url=https://acme.dev/api/premium&ownership_token=short");
ok(r.body.bypass_probes.status === "skipped_no_ownership", "invalid token format -> skipped");
ok(!calls.some(c => c.url.includes("ownership")), "invalid token -> ownership file not fetched");

// 6. verified + vulnerable mock
calls.length = 0; ownership = "match"; mode = "vulnerable"; logs.length = 0;
r = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN);
const bp = r.body.bypass_probes;
ok(bp.status === "ran" && bp.ownership_verified === true, "verified -> probes ran");
const head = bp.probes.find(p => p.probe === "head_unpaid");
const enc = bp.probes.find(p => p.probe === "encoded_slash_unpaid");
ok(head.flagged === true && head.status === 200 && head.result === "possible unpaid access", "vulnerable HEAD flagged");
ok(enc.flagged === true && enc.status === 200 && enc.length === "SECRET-PAID-BODY-CONTENT".length, "vulnerable %2F flagged with length only");
ok(bp.flagged === true && bp.label === "possible unpaid access", "overall possible unpaid access");
ok(bp.fix === "upgrade @x402/core and your HTTP adapter to >= 2.29.0 (Python >= 2.26.0, Go >= v2.29.0)", "fix text exact");
ok(!JSON.stringify(r.body).includes("SECRET-PAID-BODY"), "paid body never returned");
ok(!/CVE/i.test(JSON.stringify(bp)), "no CVE claim");
const probeCalls = calls.filter(c => c.method === "HEAD" || c.url.includes("%2F"));
ok(probeCalls.length === 2, "exactly one HEAD and one %2F request, got " + probeCalls.length);
ok(probeCalls.some(c => c.method === "GET" && c.url === "https://acme.dev/api%2Fpremium"), "%2F request URL preserved");
ok(probeCalls.every(c => !Object.keys(c.headers).some(h => /payment/i.test(h))), "probes send no payment header");
ok(calls.some(c => c.url === "https://acme.dev/.well-known/x402-api-check-ownership.txt"), "ownership fetched over https well-known");
ok(logs.some(l => l.includes('"outcome":"ran"') && l.includes('"flagged":true') && l.includes("203.0.113.1")), "gated run logged with IP and flagged");
ok(logs.every(l => !l.includes("SECRET-PAID-BODY")), "logs never contain bodies");

// 7. verified + safe mock
calls.length = 0; mode = "safe";
r = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN);
ok(r.body.bypass_probes.status === "ran" && r.body.bypass_probes.flagged === false && r.body.bypass_probes.label === null, "safe mock not flagged");
ok(r.body.bypass_probes.probes.every(p => p.flagged === false), "safe probes individually not flagged");

// 8. HEAD 2xx only
mode = "head-only";
r = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN);
ok(r.body.bypass_probes.probes.find(p => p.probe === "head_unpaid").flagged === true, "HEAD 204 flagged");
ok(r.body.bypass_probes.probes.find(p => p.probe === "encoded_slash_unpaid").flagged === false, "encoded 402 not flagged");

// 9. %2F 200 with empty body is not "with content"
mode = "encoded-empty-200";
r = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN);
ok(r.body.bypass_probes.probes.find(p => p.probe === "encoded_slash_unpaid").flagged === false, "empty 200 on %2F not flagged");

// 10. path without inner slash
calls.length = 0; mode = "vulnerable";
r = await call("url=https://acme.dev/premium&ownership_token=" + TOKEN);
ok(r.body.bypass_probes.probes.find(p => p.probe === "encoded_slash_unpaid").result === "not_applicable", "no inner slash -> %2F not applicable");
ok(!calls.some(c => c.url.includes("%2F")), "no %2F request when not applicable");

// 11. rate limit per IP on gated attempts
_resetProbeRateLimit();
let last;
for (let i = 0; i < 11; i++) last = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN, "198.51.100.7");
ok(last.body.bypass_probes.status === "skipped_rate_limited", "11th gated request from one IP is rate limited");
calls.length = 0;
last = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN, "198.51.100.7");
ok(!calls.some(c => c.method === "HEAD" || c.url.includes("%2F") || c.url.includes("ownership")), "rate limited -> no outbound probe or ownership fetch");
ok(last.body.verdict === "x402_ready", "rate limited -> terms check still returned");
const other = await call("url=https://acme.dev/api/premium&ownership_token=" + TOKEN, "198.51.100.8");
ok(other.body.bypass_probes.status === "ran", "different IP not limited");
const plain = await call("url=https://acme.dev/api/premium", "198.51.100.7");
ok(plain.body.bypass_probes.status === "skipped_no_ownership", "plain terms check unaffected by probe rate limit");

// 12. private target rejected by existing guard before anything
r = await call("url=https://localhost/api/premium&ownership_token=" + TOKEN);
ok(r.statusCode === 400, "localhost rejected");

console.log = origLog;
console.log("ALL PASS " + pass);
