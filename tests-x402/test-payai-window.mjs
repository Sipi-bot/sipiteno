import "./fixtures/legacy-settlement-proof.mjs";
// PayAI maintenance window for Base (eip155:8453), 9 Jan 2027 00:30Z (inclusive)
// to 08:00Z (exclusive). Covers the shared servePaid path and Store Check.
// Run: node tests-x402/test-payai-window.mjs
import crypto from "node:crypto";
import {
  servePaid,
  resolveBaseFacilitator,
  basePayaiWindowActive,
  BASE_PAYAI_WINDOW_START,
  BASE_PAYAI_WINDOW_END,
  CDP_FACILITATOR,
  PAYAI_FACILITATOR,
  BASE_CHAIN,
  USDC_BASE,
  BSC_CHAIN,
} from "../api/_lib/x402-paid.mjs";
import storeCheck from "../api/x402-store-check.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const OLD = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const { privateKey } = crypto.generateKeyPairSync("ed25519");
const jwk = privateKey.export({ format: "jwk" });
const CDP_SECRET = Buffer.concat([Buffer.from(jwk.d, "base64url"), Buffer.from(jwk.x, "base64url")]).toString("base64");

// Production-like env: Base flag cdp with CDP keys present.
const ENV = {
  SIPI_X402_PAY_TO_WALLET: PAYTO,
  X402_BASE_FACILITATOR: "cdp",
  CDP_API_KEY_ID: "test-cdp-key",
  CDP_API_KEY_SECRET: CDP_SECRET,
};

const BEFORE = ["2027-01-01T12:00:00Z", "2027-01-08T23:59:59Z", "2027-01-09T00:29:59.999Z"];
const INSIDE = ["2027-01-09T00:30:00.000Z", "2027-01-09T03:00:00Z", "2027-01-09T07:59:59.999Z"];
const AFTER = ["2027-01-09T08:00:00.000Z", "2027-01-09T08:00:00.001Z", "2027-01-10T00:00:00Z"];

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

const tool = {
  slug: "facilitator-route",
  path: "/api/x402/facilitator-route",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Facilitator route",
  description: "test tool for the PayAI window",
  tags: ["test"],
  params: { q: { description: "query" } },
  required: ["q"],
  exampleQuery: { q: "ok" },
  outputExample: { ok: true },
  outputSchema: { type: "object" },
  validate: (query) => (query && query.q ? { ok: true, value: query } : { ok: false, error: "q_required" }),
  run: async () => ({ ok: true, result: { ok: true, verdict: "allow" } }),
};

function payHeader(payTo, network = BASE_CHAIN, amount = "5000") {
  return Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted: { scheme: "exact", network, amount, asset: USDC_BASE, payTo },
    payload: { signature: "0x00", authorization: { from: "0xabc", to: payTo, value: amount, nonce: "0x01" } },
  })).toString("base64");
}

function hostOf(u) {
  return u.startsWith(CDP_FACILITATOR) ? "cdp" : u.startsWith(PAYAI_FACILITATOR) ? "payai" : "other";
}

function recorder(extra) {
  const hits = [];
  const fetchImpl = async (url) => {
    const u = String(url);
    hits.push({ url: u, host: hostOf(u) });
    if (u.includes("store-check.fly.dev")) {
      return new Response(JSON.stringify({ domain: "mudwtr.com", questions: [{ key: "a", answer: "yes", verdict: "pass" }], score: 1, verdict_label: "ok" }));
    }
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true, payer: "0xpayer" }));
    if (u.endsWith("/settle")) return new Response(JSON.stringify({ success: true, transaction: "0xtx", network: BASE_CHAIN, payer: "0xpayer" }));
    if (extra) { const r = await extra(u); if (r) return r; }
    return new Response("{}", { status: 200 });
  };
  return { hits, fetchImpl };
}

async function mainUnpaid(now, env = ENV) {
  const res = mkRes();
  await servePaid(tool, { method: "GET", url: tool.path + "?q=ok", headers: {}, query: { q: "ok" } }, res, {
    fetch: async () => { throw new Error("no fetch expected"); }, env, now,
  });
  return res;
}
async function mainPaid(now, network = BASE_CHAIN, env = ENV) {
  const { hits, fetchImpl } = recorder();
  const res = mkRes();
  await servePaid(tool, { method: "GET", url: tool.path + "?q=ok", headers: { "payment-signature": payHeader(PAYTO, network) }, query: { q: "ok" } }, res, { fetch: fetchImpl, env, now });
  return { res, fac: hits.filter((h) => /\/(verify|settle)$/.test(h.url)) };
}
async function storeUnpaid(now, env = ENV) {
  const res = mkRes();
  await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers: {}, query: { domain: "mudwtr.com" } }, res, {
    fetch: async () => { throw new Error("no fetch expected"); }, env, now,
  });
  return res;
}
async function storePaid(now, env = ENV) {
  const { hits, fetchImpl } = recorder();
  const res = mkRes();
  await storeCheck({ method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers: { "payment-signature": payHeader(PAYTO, BASE_CHAIN, "50000") }, query: { domain: "mudwtr.com" } }, res, { fetch: fetchImpl, env, now });
  return { res, fac: hits.filter((h) => /\/(verify|settle)$/.test(h.url)) };
}

const strip = (b) => JSON.stringify(b, (k, v) => (k === "www_authenticate" ? undefined : v));

// --- unit: window bounds ---
ok(BASE_PAYAI_WINDOW_START === "2027-01-09T00:30:00Z" && BASE_PAYAI_WINDOW_END === "2027-01-09T08:00:00Z", "window constants are 2027-01-09T00:30:00Z .. 2027-01-09T08:00:00Z");
for (const t of BEFORE) ok(!basePayaiWindowActive({}, t), "before window inactive: " + t);
for (const t of INSIDE) ok(basePayaiWindowActive({}, t), "inside window active: " + t);
for (const t of AFTER) ok(!basePayaiWindowActive({}, t), "after window inactive: " + t);
ok(basePayaiWindowActive({}, new Date("2027-01-09T01:00:00Z")), "Date object accepted");
ok(basePayaiWindowActive({}, Date.parse("2027-01-09T01:00:00Z")), "epoch ms accepted");
ok(!basePayaiWindowActive({ X402_BASE_PAYAI_WINDOW: "off" }, INSIDE[1]), "env X402_BASE_PAYAI_WINDOW=off disables the window");
ok(!basePayaiWindowActive({ X402_BASE_PAYAI_WINDOW_START: "2027-01-09T05:00:00Z" }, "2027-01-09T04:00:00Z"), "env start override respected");
ok(basePayaiWindowActive({ X402_BASE_PAYAI_WINDOW_START: "garbage" }, INSIDE[0]), "invalid env override falls back to constants");
for (const t of BEFORE.concat(AFTER)) ok(resolveBaseFacilitator(ENV, {}, t) === "cdp", "resolver outside window -> cdp: " + t);
for (const t of INSIDE) ok(resolveBaseFacilitator(ENV, {}, t) === "payai", "resolver inside window -> payai: " + t);

// --- main x402 path ---
const baseMain = strip((await mainUnpaid(BEFORE[0])).body);
for (const t of BEFORE.concat(AFTER)) {
  const u = await mainUnpaid(t);
  ok(u.code === 402, "main unpaid 402 outside window: " + t);
  ok(u.body.facilitator === CDP_FACILITATOR, "main 402 advertises CDP outside window: " + t);
  ok(strip(u.body) === baseMain, "main 402 body identical across outside-window instants: " + t);
  ok(u.body.accepts.every((a) => a.payTo === PAYTO) && !JSON.stringify(u.body).toLowerCase().includes(OLD), "main 402 payTo is 0xD9F5 (no old wallet): " + t);
  const p = await mainPaid(t);
  ok(p.res.code === 200, "main paid call succeeds outside window: " + t + " (got " + p.res.code + ")");
  ok(p.fac.length === 2 && p.fac.every((h) => h.host === "cdp"), "main verify+settle go to CDP outside window: " + t + " " + JSON.stringify(p.fac.map((h) => h.host)));
}
for (const t of INSIDE) {
  const u = await mainUnpaid(t);
  ok(u.code === 402 && u.body.facilitator === PAYAI_FACILITATOR, "main 402 advertises PayAI inside window: " + t);
  ok(u.body.accepts.every((a) => a.payTo === PAYTO) && !JSON.stringify(u.body).toLowerCase().includes(OLD), "main 402 payTo stays 0xD9F5 inside window: " + t);
  const a = JSON.parse(baseMain), b = JSON.parse(strip(u.body));
  ok(JSON.stringify(a.accepts) === JSON.stringify(b.accepts), "main accepts (price, asset, payTo) unchanged inside window: " + t);
  const p = await mainPaid(t);
  ok(p.res.code === 200, "main paid call succeeds inside window: " + t + " (got " + p.res.code + ")");
  ok(p.fac.length === 2 && p.fac.every((h) => h.host === "payai"), "main verify+settle go to PayAI inside window: " + t + " " + JSON.stringify(p.fac.map((h) => h.host)));
}
{
  const p = await mainPaid(INSIDE[1], BSC_CHAIN);
  ok(p.fac.length === 2 && p.fac.every((h) => h.host === "payai"), "BSC stays on PayAI inside window");
}

// --- Store Check ---
const baseStore = strip((await storeUnpaid(BEFORE[0])).body);
for (const t of BEFORE.concat(AFTER)) {
  const u = await storeUnpaid(t);
  ok(u.code === 402, "store unpaid 402 outside window: " + t);
  ok(u.body.facilitator === CDP_FACILITATOR && /via CDP facilitator/.test(u.body.howto), "store 402 advertises CDP outside window: " + t);
  ok(strip(u.body) === baseStore, "store 402 body identical across outside-window instants: " + t);
  ok(u.body.accepts.every((a) => a.payTo === PAYTO) && !JSON.stringify(u.body).toLowerCase().includes(OLD), "store 402 payTo is 0xD9F5 (no old wallet): " + t);
  const p = await storePaid(t);
  ok(p.res.code === 200, "store paid call succeeds outside window: " + t + " (got " + p.res.code + " " + JSON.stringify(p.res.body && p.res.body.error) + ")");
  ok(p.fac.length === 2 && p.fac.every((h) => h.host === "cdp"), "store verify+settle go to CDP outside window: " + t + " " + JSON.stringify(p.fac.map((h) => h.host)));
}
for (const t of INSIDE) {
  const u = await storeUnpaid(t);
  ok(u.code === 402 && u.body.facilitator === PAYAI_FACILITATOR && /via PayAI facilitator \(EIP-3009\)/.test(u.body.howto), "store 402 advertises PayAI inside window: " + t);
  ok(u.body.accepts.every((a) => a.payTo === PAYTO) && !JSON.stringify(u.body).toLowerCase().includes(OLD), "store 402 payTo stays 0xD9F5 inside window: " + t);
  const a = JSON.parse(baseStore), b = JSON.parse(strip(u.body));
  ok(JSON.stringify(a.accepts) === JSON.stringify(b.accepts), "store accepts unchanged inside window: " + t);
  const p = await storePaid(t);
  ok(p.res.code === 200, "store paid call succeeds inside window: " + t + " (got " + p.res.code + " " + JSON.stringify(p.res.body && p.res.body.error) + ")");
  ok(p.fac.length === 2 && p.fac.every((h) => h.host === "payai"), "store verify+settle go to PayAI inside window: " + t + " " + JSON.stringify(p.fac.map((h) => h.host)));
}
{
  // Store Check without CDP keys keeps its previous fallback outside the window.
  const env = { SIPI_X402_PAY_TO_WALLET: PAYTO };
  const p = await storePaid(BEFORE[0], env);
  ok(p.fac.length === 2 && p.fac.every((h) => h.host === "payai"), "store without CDP keys stays on PayAI outside window");
}

console.log("\n" + passes + " passed, " + fails + " failed");
if (fails) process.exit(1);
