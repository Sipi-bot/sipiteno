// Shared MPP payment guard for x402-paid.mjs (HTTP/MCP paid tools) and the
// XRPL rail:
//  - Stripe/Tempo challenge single-use: after the local + Stripe prechecks
//    succeed the challenge id is atomically RESERVED (rememberEvent) before
//    tool.run(). Reuse is rejected. If the tool fails without settling, the
//    reservation is released (forgetEvent) so the buyer can retry with the same
//    credential; if settlement fails the reservation stays burned. Stored in
//    the existing replay store (billing-store.mjs) with a bounded in-isolate
//    fallback. Only AUTHENTIC challenges (HMAC verified) are reserved/burned;
//    forged ids are used only as hashed rate-limit keys.
//  - failure rate limiting per client IP and per challenge id (hashed): repeated
//    failed credentials get 429 with no upstream work. Bounded memory.
//  - XRPL tx-hash claim: atomic, case-insensitive claim of X-RPPL-TX in the
//    same replay store immediately before tool.run(), so the same on-chain
//    payment can never deliver twice. Store errors/timeouts -> unavailable:
//    callers refuse (charged: true) instead of delivering twice.
// The store is expected to be down sometimes (Supabase timeouts), so every
// store call has a short timeout and a circuit breaker; after two failures the
// store is skipped for 30 s and the bounded memory fallback takes over (for the
// XRPL claim, which must never fall back to memory, the caller refuses).
import { Challenge, Credential } from "mppx";
import { randomUUID } from "node:crypto";
import { createHash, createHmac } from "node:crypto";
import { getBillingStore } from "./billing-store.mjs";

const TTL_MS = 15 * 60 * 1000; // in-memory entries expire after 15 minutes
const MAX_ENTRIES = 10000; // hard bound on in-memory entries
const STORE_TIMEOUT_MS = 2500; // per-store-call timeout
const BREAKER_THRESHOLD = 2; // failures before the breaker opens
const BREAKER_MS = 30 * 1000; // how long the breaker stays open
const IP_FAIL_LIMIT = 8; // failed credentials per IP per window
const CHALLENGE_FAIL_LIMIT = 3; // failed credentials per challenge id per window

const memReserved = new Map(); // "mpp-chal:<id>" -> reservedAt (burn/reserve + local mirror)
const memFails = new Map(); // "ip:<ip>" / "chal:<hash>" -> { count, firstAt }
const breaker = { failures: 0, openUntil: 0 };

function pruneMem(map, now) {
  if (map.size <= MAX_ENTRIES) return;
  for (const [k, v] of map) {
    const at = typeof v === "number" ? v : (v && v.firstAt) || 0;
    if (now - at > TTL_MS) map.delete(k);
  }
  while (map.size > MAX_ENTRIES) {
    const first = map.keys().next().value;
    if (first === undefined) break;
    map.delete(first);
  }
}

// Client IP convention shared with agent-pay-guard-limit.mjs / preview-rate-limit.mjs:
// x-vercel-forwarded-for (Vercel-managed, not client-spoofable) first, then the
// legacy headers, then the socket address.
export function clientIpOf(req) {
  if (req && req.mppClientIp) return String(req.mppClientIp);
  const h = (req && req.headers) || {};
  const raw = String(h["x-vercel-forwarded-for"] || h["x-forwarded-for"] || h["x-real-ip"] || (req && req.socket && req.socket.remoteAddress) || "").split(",")[0].trim();
  return raw || "unknown";
}

// Same derivation as x402-tempo.mjs secretKeyFor (verified identical).
function tempoSecretKeyFor(env) {
  const dedicated = String(env.MPP_SECRET_KEY || "").trim();
  if (dedicated) return dedicated;
  return createHash("sha256")
    .update(String(env.SIPI_X402_PAY_TO_WALLET || "") + ":sipiteno-mpp-v1")
    .digest("hex");
}

// Same derivation as x402-stripe-mpp.mjs secretKeyFor (verified identical).
function stripeSecretKeyFor(env) {
  const dedicated = String(env.STRIPE_MPP_SECRET_KEY || env.MPP_SECRET_KEY || "").trim();
  if (dedicated) return dedicated;
  return createHmac("sha256", String(env.STRIPE_SECRET_KEY || ""))
    .update("sipiteno-stripe-mpp-v1")
    .digest("base64");
}

// Challenge id from a credential header WITHOUT any authenticity check. Forged
// ids are never reserved or burned; callers use rateKeyFromId for those.
export function decodedMppChallengeId(authHeader) {
  try {
    const h = String(authHeader || "").trim();
    if (!h) return null;
    const cred = Credential.deserialize(h);
    const id = cred && cred.challenge && cred.challenge.id;
    return id ? String(id).slice(0, 200) : null;
  } catch {
    return null;
  }
}

// Returns the challenge id ONLY when the credential carries an authentic
// (HMAC-valid) server-issued challenge of a known MPP method.
export function authenticMppChallengeId(authHeader, env = process.env) {
  try {
    const h = String(authHeader || "").trim();
    if (!h) return null;
    const cred = Credential.deserialize(h);
    const ch = cred && cred.challenge;
    if (!ch || !ch.id) return null;
    const method = String(ch.method || "");
    if (method !== "tempo" && method !== "stripe") return null;
    const secretKey = method === "tempo" ? tempoSecretKeyFor(env) : stripeSecretKeyFor(env);
    if (!secretKey) return null;
    if (!Challenge.verify(ch, { secretKey })) return null;
    return String(ch.id).slice(0, 200);
  } catch {
    return null;
  }
}

// Hashed rate-limit key from a decoded challenge id: an attacker-supplied id is
// never trusted, only used (hashed, bounded) as a limiter bucket.
export function rateKeyFromId(challengeId) {
  const id = String(challengeId || "").trim();
  if (!id) return null;
  return "h" + createHash("sha256").update(id).digest("hex").slice(0, 24);
}

// Same fetch-adapter convention as settlement-transfer-proof.mjs: pass the
// injected fetch through; for Postgres only pass postgresFetch when the caller
// injected a non-global fetch.
function billingStoreFor(env, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  return getBillingStore(env, {
    billingStore: deps.billingStore,
    fetch: fetchImpl,
    postgresFetch: fetchImpl === globalThis.fetch ? undefined : fetchImpl,
  });
}

// One store operation with a timeout and a circuit breaker. Returns
// { down: true } when no store is configured, the breaker is open, or the call
// failed/timed out. Never throws.
function noteStoreFailure() {
  breaker.failures += 1;
  if (breaker.failures >= BREAKER_THRESHOLD) breaker.openUntil = Date.now() + BREAKER_MS;
}

function storeCall(env, deps, run) {
  const now = Date.now();
  if (now < breaker.openUntil) return Promise.resolve({ down: true });
  const store = billingStoreFor(env, deps);
  // QA r2 (P2.4): a MISSING store is reported separately from a store error or
  // timeout. Callers keep the bounded memory fallback for a missing store in
  // local/test only; in production/preview (and for any store error/timeout)
  // they must fail closed.
  if (!store) return Promise.resolve({ down: true, missing: true });
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => { noteStoreFailure(); resolve({ down: true, timedOut: true }); }, STORE_TIMEOUT_MS);
  });
  return Promise.race([
    Promise.resolve()
      .then(() => run(store))
      .then((res) => { breaker.failures = 0; return { down: false, res }; })
      .catch(() => {
        noteStoreFailure();
        return { down: true };
      }),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

// True when the deployment must fail closed with no replay store at all
// (production/preview Vercel). Local/test environments keep the bounded
// in-isolate memory fallback when no store is configured.
function storeFailClosedRequired(env = process.env) {
  const vercel = env && env.VERCEL_ENV;
  return vercel === "production" || vercel === "preview";
}

// Reserve (or burn) a challenge id. Returns { already: true } when it was
// reserved before, { reserved: true } on first claim, or { down: true } when
// the replay store failed/timed out (always) or is missing in production/
// preview. Callers must fail closed on { down } - a store error or timeout
// NEVER yields a successful reservation via the memory fallback. The memory
// fallback applies only when no store is configured in a local/test
// environment, where per-isolate single-use is an acceptable bound.
export async function reserveMppChallenge(challengeId, env = process.env, deps = {}) {
  const id = String(challengeId || "").trim();
  if (!id) return { reserved: true }; // nothing to reserve (e.g. forged credential)
  const key = "mpp-chal:" + id;
  const now = Date.now();
  pruneMem(memReserved, now);
  if (memReserved.has(key)) return { already: true };
  memReserved.set(key, now);
  const out = await storeCall(env, deps, (store) => store.rememberEvent(key));
  if (!out.down && out.res === false) return { already: true };
  if (out.down && (!out.missing || storeFailClosedRequired(env))) {
    memReserved.delete(key); // no successful reservation from a down store
    return { down: true };
  }
  return { reserved: true };
}

// Release a reservation so the buyer can retry after a tool failure that never
// settled. Best-effort: clears local memory and the store entry.
export async function releaseMppChallenge(challengeId, env = process.env, deps = {}) {
  const id = String(challengeId || "").trim();
  if (!id) return;
  const key = "mpp-chal:" + id;
  memReserved.delete(key);
  await storeCall(env, deps, (store) => store.forgetEvent(key));
}

// True when the challenge id was reserved before (local mirror or store).
export async function mppChallengeBurned(challengeId, env = process.env, deps = {}) {
  const id = String(challengeId || "").trim();
  if (!id) return false;
  const key = "mpp-chal:" + id;
  if (memReserved.has(key)) return true;
  const out = await storeCall(env, deps, (store) => store.rememberEvent(key));
  // rememberEvent=false means it already existed (burned); true means it was
  // free and is now reserved. If the store is down, memory already said false.
  return !out.down && out.res === false;
}

// True when the IP or the hashed challenge id has already exceeded the limit.
export function mppFailureLimited(req, rateKey) {
  const now = Date.now();
  const ipRec = memFails.get("ip:" + clientIpOf(req));
  if (ipRec && now - ipRec.firstAt <= TTL_MS && ipRec.count >= IP_FAIL_LIMIT) return true;
  const key = rateKey ? "chal:" + rateKey : null;
  if (key) {
    const chRec = memFails.get(key);
    if (chRec && now - chRec.firstAt <= TTL_MS && chRec.count >= CHALLENGE_FAIL_LIMIT) return true;
  }
  return false;
}

// Records one failed attempt against the IP and the (hashed) challenge id.
export function mppRecordFailure(req, rateKey) {
  const now = Date.now();
  pruneMem(memFails, now);
  const bump = (key) => {
    const rec = memFails.get(key);
    if (!rec || now - rec.firstAt > TTL_MS) memFails.set(key, { count: 1, firstAt: now });
    else rec.count += 1;
  };
  bump("ip:" + clientIpOf(req));
  if (rateKey) bump("chal:" + rateKey);
}

// Atomic, case-insensitive claim of an XRPL tx hash. { claimed: true } on first
// claim, { claimed: false } when the same hash (any letter case) was already
// claimed, { unavailable: true } when no store is configured, the breaker is
// open, or the store failed/timed out - callers must refuse (charged: true)
// rather than deliver twice. NEVER falls back to memory.
async function safeBounded(run, ms = STORE_TIMEOUT_MS) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(run).then(
        (value) => ({ ok: true, value }),
        () => ({ ok: false }),
      ),
      new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false, timedOut: true }), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function readXrplRecovery(store, hash) {
  if (!store || typeof store.listAudit !== "function") return [];
  const rows = await store.listAudit("xrpl-release-pending:" + hash, 20);
  const tokens = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    try {
      const data = JSON.parse(row.route);
      if (data && data.event === "xrpl_release_pending" && typeof data.token === "string") tokens.push(data.token);
    } catch { /* ignore unrelated audit rows */ }
  }
  return tokens;
}

export async function claimXrplTx(txHash, env = process.env, deps = {}) {
  const hash = String(txHash || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) return { unavailable: true, hash };
  let operation = null;
  const out = await storeCall(env, deps, (store) => {
    operation = Promise.resolve().then(() => store.rememberEvent("xrpl-tx:" + hash));
    return operation;
  });
  if (out.down) {
    if (!operation) return { unavailable: true, hash };
    // Only release if the underlying claim confirms that THIS request acquired
    // the hash. A replay of an already delivered payment returns false and must
    // never remove the earlier claim. This request will not deliver.
    const cleanup = operation.then(async (acquired) => {
      if (!acquired) return false;
      return await releaseOrMarkXrplTx(hash, env, deps);
    }).catch(() => false);
    const waited = await safeBounded(() => cleanup, 1500);
    return { unavailable: true, hash, retryable: Boolean(waited.ok && waited.value) };
  }
  if (out.res) return { claimed: true, hash };

  // The caller has already verified the nonce and the buyer's redemption secret.
  // A release-pending marker grants exactly one retry of an undelivered claim.
  const store = billingStoreFor(env, deps);
  if (!store || typeof store.listAudit !== "function") return { claimed: false, hash };
  let active = true;
  const recovery = await safeBounded(async () => {
    const tokens = await readXrplRecovery(store, hash);
    for (const token of tokens) {
      if (!active) return false;
      if (await store.rememberEvent("xrpl-reclaimed:" + hash + ":" + token)) {
        if (!active) {
          // The request already returned 503. Preserve one more recovery chance.
          await releaseOrMarkXrplTx(hash, env, deps);
          return false;
        }
        return true;
      }
    }
    return false;
  });
  active = false;
  if (!recovery.ok) return { unavailable: true, hash };
  return { claimed: Boolean(recovery.value), hash };
}

// Single-use claim of an XRPL nonce (P1-1): claimed together with the tx hash
// BEFORE tool.run(). Same semantics as claimXrplTx: never falls back to memory;
// { unavailable: true } on a missing store, breaker or error/timeout.
// The nonce is permanently associated with one transaction hash. Only the
// request holding that transaction's claim can call this. If an earlier attempt
// of the same transaction rolled back before delivery, its retry may reuse the
// nonce; a different transaction can never use it.
export async function claimXrplNonce(jti, env = process.env, deps = {}, txHash = null) {
  const id = String(jti || "").trim();
  if (!/^[0-9a-f]{24}$/.test(id)) return { unavailable: true, id };
  let active = true;
  const out = await storeCall(env, deps, async (store) => {
    let owned = false;
    if (txHash && typeof store.bindXrplNonce === "function") {
      const hash = String(txHash).trim().toLowerCase();
      const owner = await store.bindXrplNonce(id, hash);
      if (!owner) throw new Error("xrpl_nonce_owner_unknown");
      if (owner !== hash) return false;
      owned = true;
      if (!active) return false;
    }
    const claimed = await store.rememberEvent("xrpl-nonce:" + id);
    return Boolean(claimed) || owned;
  });
  active = false;
  if (out.down) return { unavailable: true, id };
  return { claimed: Boolean(out.res), id };
}

// QA r3 (P2-1): release a transaction claim before any delivery. Bypass the
// circuit breaker, which may have opened because of the nonce-claim failure.
// Don't delete the nonce: another transaction may own it.
export async function releaseXrplTx(txHash, env = process.env, deps = {}) {
  const hash = String(txHash || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) return { released: false };
  const store = billingStoreFor(env, deps);
  if (!store || typeof store.forgetEvent !== "function") return { released: false };
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await safeBounded(() => store.forgetEvent("xrpl-tx:" + hash));
    if (result.ok) return { released: true };
  }
  return { released: false };
}

async function releaseOrMarkXrplTx(hash, env, deps) {
  const released = await releaseXrplTx(hash, env, deps);
  if (released.released) return true;
  const store = billingStoreFor(env, deps);
  if (!store || typeof store.addAudit !== "function") return false;
  const token = randomUUID();
  const marked = await safeBounded(() => store.addAudit({
    key_id: "xrpl-release-pending:" + hash,
    route: JSON.stringify({ event: "xrpl_release_pending", token, tx_hash: hash }),
    remaining: null,
  }));
  return Boolean(marked.ok && typeof store.listAudit === "function");
}

export async function rollbackXrplTransaction(txHash, env = process.env, deps = {}) {
  const hash = String(txHash || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) return false;
  return releaseOrMarkXrplTx(hash, env, deps);
}

// Immutable final fence immediately before delivery. A delayed delete of the
// transaction claim, or recovery through a marker, can never deliver twice.
export async function claimXrplDelivery(txHash, env = process.env, deps = {}) {
  const hash = String(txHash || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) return { unavailable: true };
  let operation = null;
  const out = await storeCall(env, deps, (store) => {
    operation = Promise.resolve().then(() => store.rememberEvent("xrpl-delivery:" + hash));
    return operation;
  });
  if (!out.down) return { claimed: Boolean(out.res) };
  if (!operation) return { unavailable: true };
  const cleanup = operation.then(async (acquired) => {
    if (!acquired) return false;
    const store = billingStoreFor(env, deps);
    let removed = false;
    for (let attempt = 0; attempt < 3 && !removed; attempt++) {
      const result = await safeBounded(() => store.forgetEvent("xrpl-delivery:" + hash));
      removed = result.ok;
      // A timed-out delete may still land later; never replace this final fence
      // while an earlier delete of that same fence is unresolved.
      if (result.timedOut) break;
    }
    if (!removed) return false;
    return await releaseOrMarkXrplTx(hash, env, deps);
  }).catch(() => false);
  const waited = await safeBounded(() => cleanup, 1500);
  return { unavailable: true, retryable: Boolean(waited.ok && waited.value) };
}

// Test-only reset of the in-memory state and the breaker (billing stores are
// unaffected).
export function mppGuardTestReset() {
  memReserved.clear();
  memFails.clear();
  breaker.failures = 0;
  breaker.openUntil = 0;
}
