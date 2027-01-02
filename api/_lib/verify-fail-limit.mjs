// Per-IP limit on failed facilitator pre-/verify calls for signatures that local
// ECDSA recovery cannot verify. KV is shared across instances; memory is a
// bounded best-effort fallback when KV is unavailable or not configured.
import crypto from "node:crypto";
import { isIP } from "node:net";
import { kvCreds } from "./billing-store.mjs";

export const VERIFY_FAIL_LIMIT = 10;
export const VERIFY_FAIL_WINDOW_SECONDS = 600;

const memory = new Map();

function onVercel(env) {
  return [process.env, env].some((e) => Boolean(e && (
    e.VERCEL === "1" || e.VERCEL === 1 || e.VERCEL === true || e.VERCEL_ENV
  )));
}

// Only platform-provided addresses are trusted. On Vercel this is
// x-vercel-forwarded-for, which Vercel sets and overwrites. Outside Vercel it
// is the direct socket address. Client-controlled forwarding headers are ignored.
// If no trusted IP is available, all such requests share the "unknown" bucket.
export function clientIpForVerifyLimit(req, env = process.env) {
  if (req && typeof req.verifyClientIp === "string" && req.verifyClientIp) {
    // Internal value forwarded by an MCP handler from its outer request.
    return isIP(req.verifyClientIp) ? req.verifyClientIp : "unknown";
  }
  const h = (req && req.headers) || {};
  const value = onVercel(env)
    ? h["x-vercel-forwarded-for"]
    : req && req.socket && req.socket.remoteAddress;
  if (typeof value !== "string") return "unknown";
  const ip = value.trim();
  return isIP(ip) ? ip : "unknown";
}

function ipHash(req, env) {
  return crypto.createHash("sha256").update("verify-fail:" + clientIpForVerifyLimit(req, env)).digest("hex");
}

function memoryCount(hash) {
  const entry = memory.get(hash);
  if (!entry) return 0;
  if (entry.expires <= Date.now()) {
    memory.delete(hash);
    return 0;
  }
  return entry.count;
}

function setMemory(hash, count) {
  const entry = memory.get(hash);
  if (entry && entry.expires > Date.now()) {
    entry.count = count;
    return;
  }
  memory.set(hash, { count, expires: Date.now() + VERIFY_FAIL_WINDOW_SECONDS * 1000 });
  while (memory.size > 5000) memory.delete(memory.keys().next().value);
}

function recordMemory(hash) {
  setMemory(hash, memoryCount(hash) + 1);
}

// Keep local knowledge of successful KV counts so a later failed write adds to it.
function rememberKv(hash, count) {
  setMemory(hash, Math.max(memoryCount(hash), count));
}

async function kvFetch(creds, fetchImpl, body, pipeline = false) {
  const r = await fetchImpl(creds.url + (pipeline ? "/pipeline" : ""), {
    method: "POST",
    headers: { Authorization: "Bearer " + creds.token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(1000),
  });
  if (!r || r.ok === false) throw new Error("kv_unavailable");
  return await r.json();
}

// Bound the wait even if the fetch implementation does not honor abort.
async function bounded(fn) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(fn),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("kv_timeout")), 1000); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyFailLimitReached(req, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  if (!req) return false;
  const hash = ipHash(req, env);
  if (memoryCount(hash) >= VERIFY_FAIL_LIMIT) return true;
  const creds = kvCreds(env);
  if (!creds) return false;
  try {
    const data = await bounded(() => kvFetch(creds, fetchImpl || fetch, ["GET", "sipi:verify-fail:" + hash]));
    if (!data || data.error) throw new Error("kv_unavailable");
    const n = data.result == null ? 0 : Number(data.result);
    if (!Number.isFinite(n)) throw new Error("kv_invalid_response");
    if (n > 0) rememberKv(hash, n);
    return Math.max(n, memoryCount(hash)) >= VERIFY_FAIL_LIMIT;
  } catch {
    return memoryCount(hash) >= VERIFY_FAIL_LIMIT;
  }
}

export async function recordVerifyFail(req, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  if (!req) return;
  const hash = ipHash(req, env);
  const creds = kvCreds(env);
  if (creds) {
    try {
      const key = "sipi:verify-fail:" + hash;
      // Create the counter with its expiry, then increment without extending the window.
      const data = await bounded(() => kvFetch(creds, fetchImpl || fetch, [
        ["SET", key, "0", "EX", VERIFY_FAIL_WINDOW_SECONDS, "NX"],
        ["INCR", key],
      ], true));
      if (!Array.isArray(data) || data.length !== 2 || data.some((d) => !d || d.error)
          || !Number.isInteger(data[1].result)) throw new Error("kv_unavailable");
      rememberKv(hash, data[1].result);
      return;
    } catch {
      // Use the in-memory counter below.
    }
  }
  recordMemory(hash);
}

export function resetVerifyFailLimiterForTests() {
  memory.clear();
}
