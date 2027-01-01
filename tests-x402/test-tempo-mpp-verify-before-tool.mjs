// Tempo / Stripe MPP: an invalid credential must be rejected BEFORE any upstream fetch.
// All network is mocked; any upstream request is counted.
import "./fixtures/legacy-settlement-proof.mjs";
import { Challenge, Credential } from "mppx";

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
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.stripe.com/")) { stripeGlobal.push(u); return new Response(JSON.stringify({ id: "pi_test_1", status: "succeeded", amount: 50, currency: "usd" }), { status: 200, headers: { "content-type": "application/json" } }); }
  throw new Error("unexpected real network call: " + u);
};
const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
const D = (p) => Challenge.deserialize(p.startsWith("Payment ") ? p : "Payment " + p);
const env = { SIPI_X402_PAY_TO_WALLET: PAYTO, TEMPO_RAIL: "on", STRIPE_SECRET_KEY: "sk_test_sipiteno_mpp_unit_test_000000000000", STRIPE_PROFILE_ID: "profile_test_sipiteno" };

async function challenges(tool, query) {
  const r = mkRes();
  await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), query, headers: {} }, r, { env, lookup, fetch: async () => new Response("", { status: 404 }) });
  return String(r.h["www-authenticate"] || "").split(/, (?=Payment )/).filter((p) => p.includes("method=")).map(D);
}

async function call(tool, query, auth) {
  const r = mkRes();
  const upstream = [];
  const stripe = [];
  const fetchMock = async (url) => {
    const u = String(url);
    if (u.startsWith("https://api.stripe.com/")) { stripe.push(u); return new Response(JSON.stringify({ id: "pi_test_1", status: "succeeded", amount: 50, currency: "usd" }), { status: 200, headers: { "content-type": "application/json" } }); }
    if (u.includes("posthog")) return new Response("{}", { status: 200 });
    upstream.push(u);
    if (u.endsWith("/robots.txt")) return new Response("", { status: 404 });
    return new Response("<html><head><title>Example</title></head><body><article><h1>Example</h1><p>" + "Useful vendor terms and content. ".repeat(20) + "</p></article></body></html>", { status: 200, headers: { "content-type": "text/html" } });
  };
  await servePaid(tool, { method: "GET", url: tool.path + "?" + new URLSearchParams(query), query, headers: auth ? { authorization: auth } : {} }, r, { env, lookup, fetch: fetchMock });
  const sg = stripeGlobal.length; stripeGlobal.length = 0;
  return { status: r.code, body: r.body || {}, upstream: upstream.length, stripe: stripe.length + sg, settled: r.h["x-tempo-settled"] || r.h["x-stripe-mpp-settled"] || null };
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
}

console.log("Total " + (pass + fail) + ", pass " + pass + ", fail " + fail);
process.exit(fail ? 1 : 0);
