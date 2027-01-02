// XRPL payment binding (QA r2, P1-1): the 402 (?rail=xrpl) issues a signed,
// short-lived (10 min), single-use nonce that the buyer must include in the tx
// memo (MemoData "<slug>:<token>") and a PRIVATE redemption secret returned
// only in the 402 body (sent back in the X-RPPL-SECRET header).
//
// Why the private secret: XRPL memos and tx hashes are PUBLIC. A signed nonce
// stored only in the memo would let anyone who reads the ledger redeem the tx
// first. The nonce therefore commits to sha256(secret); redemption requires
// the secret itself, which never touches the ledger.
//
// The nonce is bound to the tool slug, the request (method + parameters, via a canonical
// hash) and the quoted drops price. Signing uses a DEDICATED env var
// (XRPL_BINDING_SECRET, falling back only to MPP_SECRET_KEY). Stripe secrets
// (STRIPE_SECRET_KEY / STRIPE_MPP_SECRET_KEY) are deliberately NOT used (QA r3,
// P2-2): a Stripe-only deployment must never enable the XRPL rail. The Tempo
// fallback derived from the public SIPI_X402_PAY_TO_WALLET is also NOT used: a
// public value must never sign redemption tokens. No new secrets are introduced
// beyond the optional XRPL_BINDING_SECRET.
import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const XRPL_NONCE_TTL_MS = 10 * 60 * 1000;

function baseSecret(env) {
  // QA r3 (P2-2): XRPL_BINDING_SECRET, falling back ONLY to MPP_SECRET_KEY.
  // Stripe-only configuration (STRIPE_SECRET_KEY / STRIPE_MPP_SECRET_KEY)
  // leaves XRPL off.
  return String((env && (env.XRPL_BINDING_SECRET || env.MPP_SECRET_KEY)) || "").trim() || null;
}

// XRPL rail is advertised/accepted ONLY when a signing secret exists. Without
// one the rail stays off and other rails keep working unchanged.
export function xrplRailEnabled(env = process.env) {
  return Boolean(baseSecret(env));
}

export function xrplSecretKeyFor(env = process.env) {
  const base = baseSecret(env);
  if (!base) return null;
  return createHmac("sha256", base).update("sipiteno-xrpl-binding-v1").digest("base64");
}

// Stable hash of the request the nonce is bound to: method + sorted params
// (routing keys like tool/rail are excluded by the caller), truncated to 64
// hex chars to keep the memo small.
export function canonicalRequestHash(method, params) {
  const sorted = {};
  for (const k of Object.keys(params || {}).sort()) sorted[k] = params[k];
  return createHash("sha256")
    .update(JSON.stringify({ m: String(method || "GET").toUpperCase(), p: sorted }))
    .digest("hex")
    .slice(0, 32);
}

const b64u = (buf) => Buffer.from(buf).toString("base64url");

// Issues { nonce, token, secret, memoData } or null when the rail is off.
// memoData is "<slug>:<token>" as raw utf-8 (callers hex-encode for the
// challenge extra). Token = base64url(payload) + "." + base64url(HMAC).
// payload keys: s slug, m method, p params hash, a drops, i issued-at,
// e expires-at, c sha256(secret)[0:32], j 24-hex nonce id (single-use key).
export function issueXrplNonce({ tool, method, params, drops, env = process.env, now = Date.now() }) {
  const key = xrplSecretKeyFor(env);
  if (!key) return null;
  const secret = randomBytes(24).toString("base64url");
  const payload = {
    s: String(tool.slug),
    m: String(method || "GET").toUpperCase(),
    p: canonicalRequestHash(method, params),
    a: String(drops),
    i: Math.floor(Number(now) / 1000),
    e: Math.floor((Number(now) + XRPL_NONCE_TTL_MS) / 1000),
    c: createHash("sha256").update(secret).digest("hex").slice(0, 32),
    j: randomBytes(12).toString("hex"),
  };
  const body = b64u(JSON.stringify(payload));
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  const token = body + "." + sig;
  return { nonce: payload, token, secret, memoData: String(tool.slug) + ":" + token };
}

function constantTimeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// Verifies a memo token against the current request. Returns
// { ok: true, nonce } or { ok: false, error }. Every check fails closed.
export function verifyXrplNonce({ tool, token, secret, method, params, drops, env = process.env, now = Date.now() }) {
  const key = xrplSecretKeyFor(env);
  if (!key) return { ok: false, error: "xrpl_nonce_not_configured" };
  const raw = String(token || "");
  const dot = raw.lastIndexOf(".");
  if (dot <= 0 || dot === raw.length - 1) return { ok: false, error: "xrpl_nonce_malformed" };
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const wantSig = createHmac("sha256", key).update(body).digest("base64url");
  if (!constantTimeEqual(sig, wantSig)) return { ok: false, error: "xrpl_nonce_bad_signature" };
  let payload;
  try { payload = JSON.parse(Buffer.from(body, "base64url").toString("utf-8")); } catch { return { ok: false, error: "xrpl_nonce_malformed" }; }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, error: "xrpl_nonce_malformed" };
  if (payload.s !== tool.slug) return { ok: false, error: "xrpl_nonce_tool_mismatch" };
  if (payload.m !== String(method || "GET").toUpperCase()) return { ok: false, error: "xrpl_nonce_request_mismatch" };
  if (String(payload.p || "") !== canonicalRequestHash(method, params)) return { ok: false, error: "xrpl_nonce_request_mismatch" };
  if (String(payload.a || "") !== String(drops)) return { ok: false, error: "xrpl_nonce_price_mismatch" };
  const exp = Number(payload.e);
  if (!Number.isFinite(exp) || exp * 1000 <= Number(now)) return { ok: false, error: "xrpl_nonce_expired" };
  if (!/^[0-9a-f]{24}$/.test(String(payload.j || ""))) return { ok: false, error: "xrpl_nonce_malformed" };
  if (!secret) return { ok: false, error: "xrpl_redemption_secret_missing" };
  const secretHash = createHash("sha256").update(String(secret)).digest("hex").slice(0, 32);
  if (!constantTimeEqual(secretHash, payload.c)) return { ok: false, error: "xrpl_redemption_secret_mismatch" };
  return { ok: true, nonce: payload };
}

// Optional trusted-IOU configuration. Env: XRPL_ACCEPTED_IOU, comma-separated
// "CURRENCY/ISSUER" entries, e.g. "USD/rIssuer". Only USD-denominated
// stablecoins may be listed; IOU values are compared with the tool's USD price.
// Empty or unset means NO IOU is accepted (XRP only), the default because the
// rail advertises XRP only. Non-secret configuration value.
export function acceptedXrplIous(env = process.env) {
  const raw = String((env && env.XRPL_ACCEPTED_IOU) || "").trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const slash = entry.indexOf("/");
      if (slash <= 0 || slash === entry.length - 1) return null;
      const currency = entry.slice(0, slash).trim();
      const issuer = entry.slice(slash + 1).trim();
      if (!currency || !issuer) return null;
      return { currency, issuer };
    })
    .filter(Boolean);
}

// Exact decimal comparison: returns -1, 0 or 1. No floats.
export function compareDecimal(a, b) {
  const pa = parseDecimal(a);
  const pb = parseDecimal(b);
  if (!pa || !pb) return null;
  const scale = Math.max(pa.scale, pb.scale);
  const ai = pa.digits * 10n ** BigInt(scale - pa.scale);
  const bi = pb.digits * 10n ** BigInt(scale - pb.scale);
  return ai === bi ? 0 : ai > bi ? 1 : -1;
}

function parseDecimal(v) {
  const s = String(v == null ? "" : v).trim();
  const m = s.match(/^(\d*)(?:\.(\d*))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  const digits = BigInt((m[1] || "0") + (m[2] || ""));
  return { digits, scale: (m[2] || "").length };
}
