import "./fixtures/legacy-settlement-proof.mjs";
// Tests for Sign-or-Stop: verdict shape, "no verdict = no charge", SIWX free tier (20/wallet/day, global cap, replay,
// DB down -> 402). Offline: Base RPC, facilitator and the Supabase counter are all mocked. Run: node tests-x402/test-sign-or-stop.mjs
import handler from "../api/x402/[tool].mjs";
import { createSIWxPayload, encodeSIWxHeader } from "@x402/extensions/sign-in-with-x";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import crypto from "node:crypto";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: undefined, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }

const USDC_B = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const EOA = "0x1111111111111111111111111111111111111111";
const PERMIT2_A = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const MAXW = "f".repeat(64);
const enc = (sel, ...ws) => "0x" + sel + ws.map((w) => (typeof w === "bigint" ? w.toString(16).padStart(64, "0") : w.replace(/^0x/, "").toLowerCase().padStart(64, "0"))).join("");
const str32 = (s) => "0x" + (32n).toString(16).padStart(64, "0") + BigInt(s.length).toString(16).padStart(64, "0") + Buffer.from(s).toString("hex").padEnd(64, "0");
const C = { [USDC_B]: "0x6080aa", [PERMIT2_A]: "0x6080bb" };

// in-memory twin of public.sos_claim_free / sos_release_free / sos_log_event
function fakeDb({ down = false, globalCap = 1000 } = {}) {
  const rows = []; const events = []; let id = 0;
  const today = () => new Date().toISOString().slice(0, 10);
  return {
    rows, events,
    async handle(fn, a) {
      if (down) throw new Error("ECONNREFUSED");
      if (a.p_key !== "test-db-key") return { ok: false, reason: "forbidden" };
      if (fn === "sos_claim_free") {
        if (rows.some((r) => r.nonce === a.p_nonce_hash)) return { ok: false, reason: "nonce_reused" };
        const w = rows.filter((r) => r.day === today() && r.wallet === a.p_wallet_hash).length;
        if (w >= 20) return { ok: false, reason: "wallet_quota", wallet_used: w };
        const g = rows.filter((r) => r.day === today()).length;
        if (g >= globalCap) return { ok: false, reason: "global_cap" };
        rows.push({ id: ++id, day: today(), wallet: a.p_wallet_hash, nonce: a.p_nonce_hash });
        return { ok: true, id, wallet_used: w + 1, global_used: g + 1 };
      }
      if (fn === "sos_release_free") { const r = rows.find((x) => x.id === a.p_id); if (r) { r.day = "1970-01-01"; r.wallet = "released"; } return { ok: !!r }; }
      if (fn === "sos_log_event") { events.push(a); return { ok: true }; }
    },
  };
}
const rpcUp = ({ down = false, codeFails = false, simError = null } = {}) => async (u, o = {}) => {
  if (String(u).includes("sourcify.dev/server")) return new Response("{}", { status: 404 });
  if (String(u).includes("4byte.sourcify.dev")) return new Response("{}", { status: 404 });
  if (down) throw new Error("ECONNREFUSED");
  const reqs = JSON.parse(o.body);
  return new Response(JSON.stringify(reqs.map((q) => {
    const [p0] = q.params || [];
    if (q.method === "eth_chainId") return { id: q.id, result: "0x2105" };
    if (q.method === "eth_getCode") return codeFails ? { id: q.id, error: { code: -32000, message: "rate limited" } } : { id: q.id, result: C[String(p0).toLowerCase()] ?? "0x" };
    if (q.method === "eth_estimateGas") return simError ? { id: q.id, error: { code: 3, message: simError } } : { id: q.id, result: "0xd6d8" };
    if (q.method === "eth_call") {
      const d = p0.data.slice(0, 10);
      if (d === "0x95d89b41") return { id: q.id, result: str32("USDC") };
      if (d === "0x313ce567") return { id: q.id, result: "0x" + (6n).toString(16).padStart(64, "0") };
      if (d === "0xdd62ed3e") return { id: q.id, result: "0x" + "0".repeat(64) };
      return { id: q.id, result: "0x" + "0".repeat(63) + "1" };
    }
    return { id: q.id, error: { code: -32601, message: "nope" } };
  })));
};
const ENV = { SIPI_X402_PAY_TO_WALLET: PAYTO, SOS_SUPABASE_URL: "https://db.example", SOS_SUPABASE_KEY: "pub", SOS_DB_KEY: "test-db-key" };
async function call(body, { headers = {}, rpc = rpcUp(), db = fakeDb(), env = ENV, verify = { isValid: true, payer: "0xabc" }, settle = { success: true, transaction: "0xtx", network: "eip155:8453", payer: "0xabc" } } = {}) {
  const calls = [];
  const f = async (u, o = {}) => {
    u = String(u);
    if (u.includes("/verify") || u.includes("/settle")) { const ep = u.split("/").pop(); calls.push(ep); return new Response(JSON.stringify(ep === "verify" ? verify : settle)); }
    if (u.startsWith("https://db.example/rest/v1/rpc/")) { const fn = u.split("/").pop(); calls.push(fn); return new Response(JSON.stringify(await db.handle(fn, JSON.parse(o.body)))); }
    calls.push("rpc"); return rpc(u, o);
  };
  const res = mkRes();
  await handler({ method: "POST", headers: { "content-type": "application/json", ...headers }, query: { tool: "sign-or-stop" }, body }, res, { fetch: f, env });
  await new Promise((r) => setTimeout(r, 5));
  return { res, calls, db };
}
const PAY = Buffer.from(JSON.stringify({ x402Version: 2, accepted: { scheme: "exact", network: "eip155:8453", amount: "10000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }, payload: { signature: "0x" + "1".repeat(130), authorization: { from: "0xabc", to: PAYTO, value: "10000", validAfter: "0", validBefore: "9999999999", nonce: "0x" + "2".repeat(64) } } })).toString("base64");

// 1) unpaid -> 402 with bazaar + sign-in-with-x + free_tier, payTo + $0.01
let r = await call({});
const ch = r.res.body;
ok(r.res.code === 402 && ch.accepts[0].payTo === PAYTO && ch.accepts[0].amount === "10000", "unpaid -> 402, payTo 0xe30f…, 10000 atomic ($0.01)");
ok(ch.extensions.bazaar && ch.extensions["sign-in-with-x"] && ch.extensions["sign-in-with-x"].supportedChains[0].chainId === "eip155:8453" && ch.free_tier.per_wallet_per_day === 20 && ch.free_tier.global_per_day === 1000, "402 advertises bazaar + SIWX (Base) + free tier 20/1000");
ok(r.calls.every((c) => c === "sos_log_call") && !r.calls.includes("verify") && !r.calls.includes("settle") && !r.calls.includes("rpc"), "unpaid 402 touches no upstream");

// 2) paid: block / allow, settled after a verdict
r = await call({ to: USDC_B, data: enc("095ea7b3", EOA, MAXW), from: PAYTO }, { headers: { "payment-signature": PAY } });
ok(r.res.code === 200 && r.res.body.verdict === "block" && r.res.body.advice === "do not sign" && r.res.body.reasons.some((x) => /^critical: /.test(x)) && r.calls.includes("settle"), "paid unlimited approve to wallet -> block with reasons, settled");
ok(r.res.body.rules_version && r.res.body.x402.paid === true, "paid answer has rules_version + x402 receipt");
r = await call({ to: USDC_B, data: enc("095ea7b3", PERMIT2_A, 5000000n), from: PAYTO }, { headers: { "payment-signature": PAY } });
ok(r.res.code === 200 && r.res.body.verdict === "allow" && r.res.body.advice === "sign" && r.calls.includes("settle"), "paid exact approve to Permit2 -> allow, settled");

// 3) no verdict = no charge
r = await call({ to: USDC_B, data: enc("095ea7b3", EOA, MAXW) }, { headers: { "payment-signature": PAY }, rpc: rpcUp({ down: true }) });
ok(r.res.code === 502 && r.res.body.charged === false && !r.calls.includes("settle"), "Base RPC down -> 502, NOT settled");
r = await call({ to: PERMIT2_A, data: "0xdeadbeef" }, { headers: { "payment-signature": PAY } });
ok(r.res.code === 422 && r.res.body.verdict === "unknown" && r.res.body.charged === false && !r.calls.includes("settle") && r.res.body.unknown_because.length > 0, "undecodable call, nothing critical -> 422 verdict unknown, NOT settled");
r = await call({ to: USDC_B, data: enc("095ea7b3", PERMIT2_A, 5n) }, { headers: { "payment-signature": PAY }, rpc: rpcUp({ codeFails: true }) });
ok(r.res.code !== 200 && !r.calls.includes("settle"), "contract-code read failed -> no verdict, NOT settled (" + r.res.code + ")");
r = await call({ to: USDC_B, data: enc("095ea7b3", EOA, MAXW) }, { headers: { "payment-signature": PAY }, settle: { success: false, errorReason: "x" } });
ok(r.res.code !== 200 || r.res.body.x402 === undefined || r.res.body.x402.paid !== true, "settle failure -> not reported as paid");
r = await call({ to: "nope" }, { headers: { "payment-signature": PAY } });
ok(r.res.code === 400 && !r.calls.includes("verify") && !r.calls.includes("settle"), "bad input -> 400, no verify/settle");

// 4) SIWX free tier
const acct = privateKeyToAccount(generatePrivateKey());
async function siwxHeader(account = acct, mutate) {
  const c = await call({});
  const d = c.res.body.extensions["sign-in-with-x"];
  const ext = { ...d.info, chainId: d.supportedChains[0].chainId, type: d.supportedChains[0].type };
  if (mutate) mutate(ext);
  const p = await createSIWxPayload(ext, account, "https://sipiteno.com/api/x402/sign-or-stop");
  return encodeSIWxHeader(p);
}
const db = fakeDb();
const okBody = { to: USDC_B, data: enc("095ea7b3", PERMIT2_A, 5000000n), from: PAYTO };
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader() }, db });
ok(r.res.code === 200 && r.res.body.verdict === "allow" && r.res.body.x402.free === true && r.res.body.x402.free_calls_left_today === 19 && !r.calls.includes("verify") && !r.calls.includes("settle"), "valid SIWX -> free verdict, 19 left, no facilitator calls");
const h1 = await siwxHeader();
r = await call(okBody, { headers: { "sign-in-with-x": h1 }, db });
ok(r.res.code === 200, "second free call ok");
r = await call(okBody, { headers: { "sign-in-with-x": h1 }, db });
ok(r.res.code === 402 && r.res.body.error === "siwx_nonce_reused", "replayed SIWX nonce -> 402 siwx_nonce_reused");
for (let i = 0; i < 18; i++) await call(okBody, { headers: { "sign-in-with-x": await siwxHeader() }, db });
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader() }, db });
ok(r.res.code === 402 && r.res.body.error === "free_quota_exhausted_for_wallet" && r.res.body.accepts[0].payTo === PAYTO, "21st free call same wallet/day -> 402 pay instead");
ok(db.rows.filter((x) => x.day !== "1970-01-01").length === 20 && db.rows.every((x) => !x.wallet.startsWith("0x")), "20 rows counted, wallets stored only as hashes");
const other = privateKeyToAccount(generatePrivateKey());
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader(other) }, db });
ok(r.res.code === 200 && r.res.body.x402.free_calls_left_today === 19, "a different wallet still gets its own 20");
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader(other) }, db: fakeDb({ globalCap: 0 }) });
ok(r.res.code === 402 && r.res.body.error === "free_global_cap_reached", "global daily cap reached -> 402");
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader() }, db: fakeDb({ down: true }) });
ok(r.res.code === 402 && r.res.body.error === "free_tier_unavailable", "counter DB down -> fail closed 402 (no free call)");
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader() }, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
ok(r.res.code === 402 && r.res.body.error === "free_tier_not_configured", "free tier not configured -> 402");
// tampered signature / wrong domain / wrong chain
let bad = JSON.parse(Buffer.from(await siwxHeader(), "base64").toString()); bad.signature = bad.signature.slice(0, -4) + "0000";
r = await call(okBody, { headers: { "sign-in-with-x": Buffer.from(JSON.stringify(bad)).toString("base64") }, db: fakeDb() });
ok(r.res.code === 402 && r.res.body.error !== undefined && !String(r.res.body.error).startsWith("free_quota"), "tampered SIWX signature -> 402 (" + r.res.body.error + ")");
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader(acct, (e) => { e.domain = "evil.example"; e.uri = "https://evil.example/api/x402/sign-or-stop"; }).catch(() => "x") }, db: fakeDb() });
ok(r.res.code === 402, "SIWX for another domain -> 402");
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader(acct, (e) => { e.chainId = "eip155:1"; }) }, db: fakeDb() });
ok(r.res.code === 402 && r.res.body.error === "siwx_unsupported_chain", "SIWX on another chain -> 402");
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader(acct, (e) => { e.issuedAt = new Date(Date.now() - 3600e3).toISOString(); e.expirationTime = undefined; }) }, db: fakeDb() });
ok(r.res.code === 402, "stale SIWX (issued 1h ago) -> 402");
// free call that cannot reach a verdict releases its slot
const db2 = fakeDb();
r = await call({ to: PERMIT2_A, data: "0xdeadbeef" }, { headers: { "sign-in-with-x": await siwxHeader() }, db: db2 });
ok(r.res.code === 422 && r.res.body.free_call_used === false && db2.rows.every((x) => x.day === "1970-01-01") && r.calls.includes("sos_release_free"), "free call with unknown verdict -> 422, slot released");
r = await call(okBody, { headers: { "sign-in-with-x": await siwxHeader() }, db: db2, rpc: rpcUp({ down: true }) });
ok(r.res.code === 502 && r.calls.includes("sos_release_free"), "free call with RPC down -> 502, slot released");
// payment header wins over SIWX
r = await call(okBody, { headers: { "payment-signature": PAY, "sign-in-with-x": await siwxHeader() }, db: fakeDb() });
ok(r.res.code === 200 && r.res.body.x402.paid === true && !r.calls.includes("sos_claim_free"), "payment header present -> paid path, no free claim");
// metrics
ok(db.events.length > 0 && db.events.every((e) => e.p_key === "test-db-key" && (!e.p_payer_hash || /^[0-9a-f]{64}$/.test(e.p_payer_hash))), "events logged with hashed payer only");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
