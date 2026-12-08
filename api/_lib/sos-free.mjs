// Sign-or-Stop free tier: x402 Sign-In-With-X (CAIP-122 / SIWE, x402 v2 extension) -> 20 free verdicts per wallet per
// UTC day, hard global cap 1,000 free verdicts per UTC day. Counters live in Postgres (Supabase, free plan) behind one
// SECURITY DEFINER function that checks a server key and takes an advisory lock, so the caps hold across instances.
// Wallets are stored only as HMAC hashes. If the counter store is unreachable, the free tier fails closed (402).
import crypto from "node:crypto";
import { parseSIWxHeader, validateSIWxMessage, verifySIWxSignature, buildSIWxSchema } from "@x402/extensions/sign-in-with-x";

export const FREE_PER_WALLET = 20;
export const FREE_GLOBAL = 1000;
export const SIWX_KEY = "sign-in-with-x";
export const SIWX_ORIGIN = "https://sipiteno.com";
const CHAIN = "eip155:8453";

export function siwxDeclaration(path, now = Date.now(), statement) {
  const issuedAt = new Date(now).toISOString();
  return {
    info: {
      domain: new URL(SIWX_ORIGIN).host,
      uri: SIWX_ORIGIN + path,
      statement: statement || `Free Sign-or-Stop verdict: ${FREE_PER_WALLET} per wallet per UTC day (global cap ${FREE_GLOBAL}/day). No payment, no funds moved.`,
      version: "1",
      nonce: crypto.randomBytes(16).toString("hex"),
      issuedAt,
      expirationTime: new Date(now + 5 * 60 * 1000).toISOString(),
      resources: [SIWX_ORIGIN + path],
    },
    supportedChains: [{ chainId: CHAIN, type: "eip191" }],
    schema: buildSIWxSchema(),
  };
}

export const freeTierInfo = () => ({ per_wallet_per_day: FREE_PER_WALLET, global_per_day: FREE_GLOBAL, day: "UTC", how: "Sign the sign-in-with-x challenge from this 402 with your wallet and resend the same request with the SIGN-IN-WITH-X header (base64 JSON). No payment." });

function hmac(key, s) { return crypto.createHmac("sha256", String(key)).update(String(s)).digest("hex"); }

async function rpc(env, fetchImpl, fn, args, timeoutMs = 4000) {
  const url = String(env.SOS_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(env.SOS_SUPABASE_KEY || "");
  if (!url || !key || !env.SOS_DB_KEY) return { error: "free_tier_not_configured" };
  try {
    const r = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_key: env.SOS_DB_KEY, ...args }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return { error: "free_tier_unavailable", status: r.status };
    return { data: await r.json() };
  } catch (e) {
    return { error: "free_tier_unavailable", detail: String((e && e.message) || e).slice(0, 100) };
  }
}

// Default smart-wallet verifier (EIP-1271 / EIP-6492) over public Base RPC; EOAs are verified offline first.
async function defaultVerifier() {
  const { createPublicClient, http } = await import("viem");
  const { base } = await import("viem/chains");
  const c = createPublicClient({ chain: base, transport: http("https://mainnet.base.org", { timeout: 5000 }) });
  return (args) => c.verifyMessage(args);
}

// header -> { ok:true, wallet, used, remaining, claimId } | { ok:false, reason }
export async function claimFree(header, { env = process.env, fetch: fetchImpl = fetch, path, verifier, now } = {}) {
  let payload;
  try { payload = parseSIWxHeader(String(header)); } catch { return { ok: false, reason: "siwx_malformed" }; }
  if (payload.chainId !== CHAIN) return { ok: false, reason: "siwx_unsupported_chain" };
  if (path && payload.uri && new URL(payload.uri).pathname !== path) return { ok: false, reason: "siwx_uri_mismatch" };
  const v = await validateSIWxMessage(payload, new URL(SIWX_ORIGIN), { maxAge: 5 * 60 * 1000 });
  if (!v.isValid) return { ok: false, reason: v.invalidReason };
  let s = await verifySIWxSignature(payload);
  if (!s.isValid) {
    try { s = await verifySIWxSignature(payload, { evmVerifier: verifier || (await defaultVerifier()) }); } catch { /* keep invalid */ }
  }
  if (!s.isValid) return { ok: false, reason: s.invalidReason || "invalid_siwx_signature" };
  const wallet = String(s.payer || payload.address).toLowerCase();
  const r = await rpc(env, fetchImpl, "sos_claim_free", { p_wallet_hash: hmac(env.SOS_DB_KEY, wallet), p_nonce_hash: hmac(env.SOS_DB_KEY, wallet + ":" + payload.nonce) }, 8000);
  if (r.error) return { ok: false, reason: r.error };
  const d = r.data || {};
  if (!d.ok) return { ok: false, reason: d.reason === "wallet_quota" ? "free_quota_exhausted_for_wallet" : d.reason === "global_cap" ? "free_global_cap_reached" : d.reason === "nonce_reused" ? "siwx_nonce_reused" : "free_tier_unavailable" };
  return { ok: true, wallet, used: d.wallet_used, remaining: Math.max(0, FREE_PER_WALLET - d.wallet_used), claimId: d.id };
}

export async function releaseFree(claim, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  if (!claim || !claim.claimId) return;
  await rpc(env, fetchImpl, "sos_release_free", { p_id: claim.claimId });
}

// Best-effort metrics row (never blocks an answer for more than 1.5 s).
export async function logEvent(ev, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  if (!env.SOS_SUPABASE_URL) return;
  const payer = ev.payer ? hmac(env.SOS_DB_KEY, String(ev.payer).toLowerCase()) : null;
  await Promise.race([
    rpc(env, fetchImpl, "sos_log_event", { p_mode: ev.mode, p_payer_hash: payer, p_verdict: ev.verdict || null, p_settled: Boolean(ev.settled), p_latency_ms: Math.round(ev.latency_ms || 0), p_error: ev.error || null }),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
}
