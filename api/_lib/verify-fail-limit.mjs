// Per-IP limit on failed facilitator pre-/verify calls for signatures that local
// ECDSA recovery cannot verify. KV is shared across instances; memory is a
// bounded best-effort fallback when KV is unavailable or not configured.
import crypto from "node:crypto";
import { kvCreds } from "./billing-store.mjs";

export const VERIFY_FAIL_LIMIT = 10;
export const VERIFY_FAIL_WINDOW_SECONDS = 600;

const memory = new Map();

export function clientIpForVerifyLimit(req) {
  if (req && typeof req.verifyClientIp === "string" && req.verifyClientIp) return req.verifyClientIp;
  const h = (req && req.headers) || {};
  const value = h["x-vercel-forwarded-for"] || h["x-forwarded-for"] || h["x-real-ip"] || (req && req.socket && req.socket.remoteAddress) || "";
  return String(value).split(",")[0].trim().slice(0, 100) || "unknown";
}

function ipHash(req) {
  return crypto.createHash("sha256").update("verify-fail:" + clientIpForVerifyLimit(req)).digest("hex");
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

function recordMemory(hash) {
  const count = memoryCount(hash);
  if (count > 0) {
    memory.get(hash).count++;
    return;
  }
  memory.set(hash, { count: 1, expires: Date.now() + VERIFY_FAIL_WINDOW_SECONDS * 1000 });
  while (memory.size > 5000) memory.delete(memory.keys().next().value);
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
  const hash = ipHash(req);
  if (memoryCount(hash) >= VERIFY_FAIL_LIMIT) return true;
  const creds = kvCreds(env);
  if (!creds) return false;
  try {
    const data = await bounded(() => kvFetch(creds, fetchImpl || fetch, ["GET", "sipi:verify-fail:" + hash]));
    if (!data || data.error) throw new Error("kv_unavailable");
    const n = data.result == null ? 0 : Number(data.result);
    if (!Number.isFinite(n)) throw new Error("kv_invalid_response");
    return n >= VERIFY_FAIL_LIMIT;
  } catch {
    return memoryCount(hash) >= VERIFY_FAIL_LIMIT;
  }
}

export async function recordVerifyFail(req, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  if (!req) return;
  const hash = ipHash(req);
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
