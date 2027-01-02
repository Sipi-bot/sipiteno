// Tempo / Stripe MPP: an invalid credential must be rejected BEFORE any upstream fetch.
// All network is mocked; any upstream request is counted.
import "./fixtures/legacy-settlement-proof.mjs";
import { Challenge, Credential } from "mppx";
import { mppGuardTestReset } from "../api/_lib/mpp-guard.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
const { servePaid } = await import("../api/_lib/x402-paid.mjs");
const { pageReadTool } = await import("../api/_lib/x402tools/page-read.mjs");
const { webSearchTool } = await import("../api/_lib/x402tools/web-search.mjs");
const { webPageMarkdownTool } = await import("../api/_lib/x402tools/web-page-markdown.mjs");
const { vendorLegalAuditTool } = await import("../api/_lib/x402tools/vendor-legal-audit.mjs");

let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; console.log("PASS " + name); } else { fail++; console.log("FAIL " + name); } };
const mkRes = () => ({ code: 0, h: {}, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[String(k).toLowerCase()] = v; } });
const stripeGlobal = [];
const realFetch = globalThis.fetch;
const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600; // Unix SECONDS
// Valid granted SPT (docs example shape): 50-cent USD limit, nothing captured.
const grantedToken = (over = {}) => JSON.stringify({
  id: "spt_test_1234567890",
  object: "shared_payment.granted_token",
  created: Math.floor(Date.now() / 1000),
  deactivated_at: null,
  deactivated_reason: null,
  livemode: false,
  usage_details: { amount_captured: { value: 0, currency: "usd" } },
  usage_limits: { currency: "usd", expires_at: FUTURE_EXP, max_amount: 50 },
  ...over,
});
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith("https://api.stripe.com/v1/shared_payment/granted_tokens/")) {
    const spt = decodeURIComponent(u.split("/granted_tokens/")[1] || "");
    if (spt === "spt_test_1234567890") return new Response(grantedToken(), { status: 200, headers: { "content-type": "application/json" } });
    if (spt === "spt_retrieve_fail") return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500, headers: { "content-type": "application/json" } });
    if (spt === "spt_test_deactivated") return new Response(grantedToken({ deactivated_at: Math.floor(Date.now() / 1000), deactivated_reason: "consumed" }), { status: 200, headers: { "content-type": "application/json" } });
    if (spt === "spt_test_expired") return new Response(grantedToken({ usage_limits: { currency: "usd", expires_at: Math.floor(Date.now() / 1000) - 60, max_amount: 50 } }), { status: 200, headers: { "content-type": "application/json" } });
    if (spt === "spt_test_insufficient") return new Response(grantedToken({ usage_limits: { currency: "usd", expires_at: FUTURE_EXP, max_amount: 49 } }), { status: 200, headers: { "content-type": "application/json" } });
    if (spt === "spt_test_wrong_currency") return new Response(grantedToken({ usage_limits: { currency: "eur", expires_at: FUTURE_EXP, max_amount: 50 } }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ error: { code: "resource_missing" } }), { status: 404, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://api.stripe.com/")) { stripeGlobal.push(u); return new Response(JSON.stringify({ id: "pi_test_1", status: "succeeded", amount: 50, currency: "usd" }), { status: 200, headers: { "content-type": "application/json" } }); }
  throw new Error("unexpected real network call: " + u);
};
const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
const D = (p) => Challenge.deserialize(p.startsWith("Payment ") ? p : "Payment " + p);
const env = { SIPI_X402_PAY_TO_WALLET: PAYTO, TEMPO_RAIL: "on", STRIPE_SECRET_KEY: "sk_test_placeholder_sipiteno", STRIPE_PROFILE_ID: "profile_test_sipiteno" };

async function challenges(tool, query) {
  const r = mkRes();
  await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), query, headers: {} }, r, { env, lookup, fetch: async () => new Response("", { status: 404 }) });
  return String(r.h["www-authenticate"] || "").split(/, (?=Payment )/).filter((p) => p.includes("method=")).map(D);
}

// opts.reset: reset the shared failure guard before the call (default true).
// opts.ip: send a distinct client IP (the guard rate-limits per IP).
async function call(tool, query, auth, opts = {}) {
  if (opts.reset !== false) mppGuardTestReset();
  const r = mkRes();
  const upstream = [];
  let stripeCharges = 0; // PaymentIntent calls only; the SPT retrieve is part of the precheck
  const fetchMock = async (url) => {
    const u = String(url);
    if (u.startsWith("https://api.stripe.com/v1/shared_payment/granted_tokens/")) return globalThis.fetch(url);
    if (u.startsWith("https://api.stripe.com/")) { stripeCharges++; return new Response(JSON.stringify({ id: "pi_test_1", status: "succeeded", amount: 50, currency: "usd" }), { status: 200, headers: { "content-type": "application/json" } }); }
    if (u.includes("posthog")) return new Response("{}", { status: 200 });
    upstream.push(u);
    if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
    return new Response("<html><head><title>Example</title></head><body><article><h1>Example</h1><p>" + "Useful vendor terms and content. ".repeat(20) + "</p></article></body></html>", { status: 200, headers: { "content-type": "text/html" } });
  };
  const headers = auth ? { authorization: auth } : {};
  if (opts.ip) headers["x-vercel-forwarded-for"] = opts.ip;
  await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), query, headers }, r, { env, lookup, fetch: fetchMock });
  const sg = stripeGlobal.filter((u) => !u.includes("/shared_payment/")).length; stripeGlobal.length = 0;
  return { status: r.code, body: r.body || {}, upstream: upstream.length, stripe: stripeCharges + sg, settled: r.h["x-tempo-settled"] || r.h["x-stripe-mpp-settled"] || null };
}

// ---- Tempo ----
for (const [tool, query] of [[pageReadTool, { url: "https://site.example/article" }], [webPageMarkdownTool, { url: "https://site.example/article" }], [webSearchTool, { q: "x402 payments" }]]) {
  const chs = await challenges(tool, query);
  const tempo = chs.find((c) => c.method === "tempo");
  ok(Boolean(tempo), tool.slug + ": Tempo challenge issued");
  const bad = [
    ["garbage credential", "Payment garbage"],
    ["undecodable payload", "Payment " + Buffer.from("{}").toString("base64url")],
    ["invalid transaction signature", Credential.serialize(Credential.from({ challenge: tempo, payload: { type: "transaction", signature: "0x00" } }))],
    ["unknown transaction hash", Credential.serialize(Credential.from({ challenge: tempo, payload: { type: "hash", hash: "0x" + "1".repeat(64) } }))],
    ["forged challenge id", Credential.serialize(Credential.from({ challenge: { ...tempo, id: "forged" }, payload: { type: "transaction", signature: "0x76" + "00".repeat(80) } }))],
  ];
  for (const [name, auth] of bad) {
    const out = await call(tool, query, auth);
    ok(out.status === 402 && out.upstream === 0 && !out.settled, tool.slug + " Tempo " + name + ": HTTP " + out.status + ", upstream calls=" + out.upstream);
  }
}

// ---- Tempo rate limiting: repeated failed credentials per IP get 429 ----
{
  mppGuardTestReset();
  const tool = pageReadTool;
  const query = { url: "https://site.example/article" };
  const chs = await challenges(tool, query);
  const tempo = chs.find((c) => c.method === "tempo");
  const badAuth = "Payment garbage"; // no challenge id: failures count against the IP only
  const statuses = [];
  for (let i = 0; i < 10; i++) statuses.push((await call(tool, query, badAuth, { reset: false, ip: "10.9.9.9" })).status);
  ok(statuses.filter((s) => s === 402).length === 8 && statuses.slice(8).every((s) => s === 429), "Tempo repeated failed credentials rate-limited after 8 per IP: " + statuses.join(","));
  mppGuardTestReset();
}

// ---- Stripe MPP (Flagship 10) ----
{
  const tool = vendorLegalAuditTool;
  const query = { domain: "stripe.com" };
  const chs = await challenges(tool, query);
  const stripe = chs.find((c) => c.method === "stripe");
  ok(Boolean(stripe), "vendor-legal-audit: Stripe MPP challenge issued");
  const ser = (challenge, payload) => Credential.serialize(Credential.from({ challenge, payload }));
  const bad = [
    ["garbage credential", "Payment abc"],
    ["missing spt", ser(stripe, {})],
    ["forged challenge id", ser({ ...stripe, id: "forged" }, { spt: "spt_test_1" })],
    ["tampered amount", ser({ ...stripe, request: { ...stripe.request, amount: "1" } }, { spt: "spt_test_1" })],
    ["expired challenge", ser({ ...stripe, expires: "2020-01-01T00:00:00.000Z" }, { spt: "spt_test_1" })],
    ["forged spt (retrieve 404)", ser(stripe, { spt: "spt_forged_not_granted" })],
    ["retrieve failure (fail closed)", ser(stripe, { spt: "spt_retrieve_fail" })],
    ["deactivated spt", ser(stripe, { spt: "spt_test_deactivated" })],
    ["expired spt (unix seconds)", ser(stripe, { spt: "spt_test_expired" })],
    ["insufficient remaining limit", ser(stripe, { spt: "spt_test_insufficient" })],
    ["wrong currency spt", ser(stripe, { spt: "spt_test_wrong_currency" })],
  ];
  for (const [name, auth] of bad) {
    const out = await call(tool, query, auth);
    ok(out.status === 402 && out.upstream === 0 && out.stripe === 0, "Stripe MPP " + name + ": HTTP " + out.status + ", upstream calls=" + out.upstream + ", stripe calls=" + out.stripe);
  }
  const good = await call(tool, query, ser(stripe, { spt: "spt_test_1234567890" }));
  ok(good.status === 200 && good.upstream > 0 && good.stripe === 1, "Stripe MPP valid credential still runs the tool and settles once: HTTP " + good.status + ", upstream=" + good.upstream + ", stripe=" + good.stripe);
  // A credential issued for another amount must not be accepted for this route.
  const other = await call(tool, query, ser({ ...stripe, request: { ...stripe.request, amount: "999" } }, { spt: "spt_test_1" }));
  ok(other.status === 402 && other.upstream === 0, "Stripe MPP credential for another amount: HTTP " + other.status + ", upstream=" + other.upstream);
  // A challenge id burned by one failed attempt cannot be reused, even with a
  // now-valid SPT: the reuse is refused with zero upstream and zero Stripe work.
  mppGuardTestReset();
  const first = await call(tool, query, ser(stripe, { spt: "spt_test_deactivated" }));
  ok(first.status === 402, "Stripe MPP failed attempt burns the challenge id: HTTP " + first.status);
  const reuse = await call(tool, query, ser(stripe, { spt: "spt_test_1234567890" }), { reset: false });
  ok(reuse.status === 402 && reuse.body.error === "payment_challenge_already_used" && reuse.upstream === 0 && reuse.stripe === 0, "Stripe MPP failed challenge cannot be reused: HTTP " + reuse.status + ", upstream=" + reuse.upstream + ", stripe=" + reuse.stripe);
  // Repeated reuse attempts are rate-limited per challenge id, even from fresh IPs.
  const reuseStatuses = [];
  for (let i = 0; i < 5; i++) {
    const r2 = await call(tool, query, ser(stripe, { spt: "spt_test_1234567890" }), { ip: "198.51.100." + i, reset: false });
    reuseStatuses.push(r2.status);
  }
  ok(reuseStatuses.every((s) => s === 429), "burned-challenge repeats rate-limited by challenge id (reuse + earlier failures exceed the limit): " + reuseStatuses.join(","));
  mppGuardTestReset();
}

globalThis.fetch = realFetch;
console.log("Total " + (pass + fail) + ", pass " + pass + ", fail " + fail);
process.exit(fail ? 1 : 0);
