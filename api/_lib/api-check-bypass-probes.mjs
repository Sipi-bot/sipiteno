// Ownership-gated unpaid-bypass probes for the free /x402-api-check.
// Option B (Maryan, 1 Jan 2027): the HEAD and %2F probes run ONLY when the caller
// proves control of the target host by publishing a token they chose at
//   https://<target-host>/.well-known/x402-api-check-ownership.txt
// and passing the same token as ownership_token=. Without a valid proof the
// probes are skipped and the existing unauthenticated 402-terms read is unchanged.
// Defensive self-testing for operators; not a third-party scanner.
import { guardedFetch } from "./ssrf-guard.mjs";

export const OWNERSHIP_PATH = "/.well-known/x402-api-check-ownership.txt";
export const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;
const OWNERSHIP_TIMEOUT_MS = 4000;
const PROBE_TIMEOUT_MS = 4000;
const MAX_OWNERSHIP_BYTES = 4096;
const MAX_COUNT_BYTES = 2_000_000;
const UA = "Mozilla/5.0 (compatible; X402ApiCheck/1.0; +https://sipiteno.com/x402-api-check)";

export const FIX_TEXT = "upgrade @x402/core and your HTTP adapter to >= 2.29.0 (Python >= 2.26.0, Go >= v2.29.0)";
export const SOURCES = [
  "https://botpatch.ai/p/37/x402-security-fixes-upgrade-past",
  "x402 changelog: HEAD unpaid-access fix (#3796)",
  "x402 changelog: %2F path unpaid-access fix (#3542)",
];

// Per-IP sliding window for requests that ask for the gated probes (ownership_token present).
export const PROBE_WINDOW_MS = 10 * 60 * 1000;
export const PROBE_CAP = 10;
const HITS = new Map();

export function clientIp(req) {
  const h = (req && req.headers) || {};
  return String(h["x-forwarded-for"] || h["x-real-ip"] || "").split(",")[0].trim() || "unknown";
}

export function probeRateLimit(ip, now = Date.now()) {
  const arr = (HITS.get(ip) || []).filter((t) => now - t < PROBE_WINDOW_MS);
  arr.push(now);
  HITS.set(ip, arr);
  if (HITS.size > 5000) {
    for (const [k, v] of HITS) if (v.every((t) => now - t >= PROBE_WINDOW_MS)) HITS.delete(k);
  }
  return {
    ok: arr.length <= PROBE_CAP,
    remaining: Math.max(0, PROBE_CAP - arr.length),
    retry_after_s: Math.ceil(PROBE_WINDOW_MS / 1000),
  };
}
export function _resetProbeRateLimit() { HITS.clear(); }

export function howToProve(host) {
  return "To run the HEAD and %2F unpaid-bypass probes on your own endpoint: choose a token of 16-128 letters, digits, '-' or '_', publish it as the only content of https://" + host + OWNERSHIP_PATH + ", then call this check again with &ownership_token=<your token>. Remove the file afterwards if you like.";
}

async function readCapped(res, max) {
  const reader = res.body && res.body.getReader ? res.body.getReader() : null;
  if (!reader) return { bytes: 0, text: "" };
  let total = 0;
  const chunks = [];
  try {
    while (total <= max) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      chunks.push(value);
    }
  } finally {
    try { await reader.cancel(); } catch {}
  }
  const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return { bytes: total, text: buf.toString("utf8") };
}

async function countBytes(res) {
  const reader = res.body && res.body.getReader ? res.body.getReader() : null;
  if (!reader) return 0;
  let total = 0;
  try {
    while (total < MAX_COUNT_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
    }
  } finally {
    try { await reader.cancel(); } catch {}
  }
  return total;
}

export async function verifyOwnership(host, token, { fetchImpl = guardedFetch } = {}) {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) {
    return { verified: false, reason: "ownership_token must be 16-128 characters of letters, digits, '-' or '_'" };
  }
  const url = "https://" + host + OWNERSHIP_PATH;
  let res;
  try {
    res = await fetchImpl(url, { method: "GET", redirect: "manual", headers: { "User-Agent": UA, Accept: "text/plain" } }, { maxRedirects: 0, deadlineMs: OWNERSHIP_TIMEOUT_MS });
  } catch (e) {
    return { verified: false, reason: "ownership file could not be fetched (" + String((e && e.message) || "error").slice(0, 60) + ")" };
  }
  if (res.status >= 300 && res.status < 400) {
    try { if (res.body && res.body.cancel) await res.body.cancel(); } catch {}
    return { verified: false, reason: "ownership file answered a redirect (HTTP " + res.status + "); it must be served directly with HTTP 200" };
  }
  if (res.status !== 200) {
    try { if (res.body && res.body.cancel) await res.body.cancel(); } catch {}
    return { verified: false, reason: "ownership file answered HTTP " + res.status };
  }
  const { bytes, text } = await readCapped(res, MAX_OWNERSHIP_BYTES);
  if (bytes > MAX_OWNERSHIP_BYTES) return { verified: false, reason: "ownership file is too large" };
  const got = text.replace(/^\uFEFF/, "").trim();
  if (got !== token) return { verified: false, reason: "ownership file content does not match ownership_token" };
  return { verified: true, reason: "ownership file matched ownership_token" };
}

async function probeOnce(url, method, fetchImpl) {
  try {
    const res = await fetchImpl(url, { method, redirect: "manual", headers: { "User-Agent": UA } }, { maxRedirects: 0, deadlineMs: PROBE_TIMEOUT_MS });
    const length = method === "HEAD" ? 0 : await countBytes(res);
    if (method === "HEAD") { try { if (res.body && res.body.cancel) await res.body.cancel(); } catch {} }
    return { status: res.status, content_type: res.headers.get("content-type") || null, length };
  } catch (e) {
    return { status: 0, content_type: null, length: 0, error: String((e && e.message) || "error").slice(0, 60) };
  }
}

export function encodedSlashUrl(target) {
  const u = new URL(target);
  const p = u.pathname;
  const i = p.lastIndexOf("/");
  if (i <= 0) return null;
  return u.origin + p.slice(0, i) + "%2F" + p.slice(i + 1);
}

export function pathShape(target) {
  try {
    const p = new URL(target).pathname;
    return p.split("/").filter(Boolean).length + " segments, " + p.length + " chars";
  } catch { return "unknown"; }
}

export async function runBypassProbes(target, { fetchImpl = guardedFetch } = {}) {
  const head = await probeOnce(target, "HEAD", fetchImpl);
  const headFlag = head.status >= 200 && head.status < 300;
  const probes = [{
    probe: "head_unpaid",
    request: "HEAD " + new URL(target).pathname + " without payment",
    ...head,
    flagged: headFlag,
    result: headFlag ? "possible unpaid access" : head.status === 0 ? "no response" : "not flagged",
    evidence: headFlag
      ? "HEAD without payment answered HTTP " + head.status + " (content-type " + (head.content_type || "none") + ")"
      : "HEAD without payment answered HTTP " + (head.status || "nothing") + "; a 2xx would suggest possible unpaid access",
  }];

  const enc = encodedSlashUrl(target);
  if (!enc) {
    probes.push({
      probe: "encoded_slash_unpaid",
      request: null,
      status: null,
      flagged: false,
      result: "not_applicable",
      evidence: "the path has no inner '/' to encode as %2F",
    });
  } else {
    const g = await probeOnce(enc, "GET", fetchImpl);
    const flag = g.status >= 200 && g.status < 300 && g.length > 0;
    probes.push({
      probe: "encoded_slash_unpaid",
      request: "GET " + new URL(enc).pathname + " without payment",
      ...g,
      flagged: flag,
      result: flag ? "possible unpaid access" : g.status === 0 ? "no response" : "not flagged",
      evidence: flag
        ? "GET with the last '/' encoded as %2F and no payment answered HTTP " + g.status + " with " + g.length + " bytes (content-type " + (g.content_type || "none") + ")"
        : "GET with the last '/' encoded as %2F and no payment answered HTTP " + (g.status || "nothing") + " with " + g.length + " bytes; a 2xx with content would suggest possible unpaid access",
    });
  }
  const flagged = probes.some((p) => p.flagged);
  return { probes, flagged };
}

export function logProbeRun(entry) {
  try { console.log("[x402-api-check-probes] " + JSON.stringify({ timestamp: new Date().toISOString(), ...entry })); } catch {}
}
