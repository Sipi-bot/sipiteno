// Outbound fetch guard for tools that take a user-supplied URL (SSRF protection):
// http/https only, default ports only, no credentials, hostname must resolve to public IPs only,
// redirects followed manually (max 3) and re-checked at every hop.
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import net from "node:net";
import { isPrivateIp, UPSTREAM_DEADLINE_MS } from "../ssrf-guard.mjs";

// Captured at module load so a test that swaps globalThis.fetch is still
// recognised as an injected fetch double.
const NATIVE_FETCH = globalThis.fetch;

export { isPrivateIp };

export function parsePublicUrl(raw) {
  let u;
  try { u = new URL(String(raw || "").trim()); } catch { return { ok: false, error: "invalid_url" }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: "only_http_or_https" };
  if (u.username || u.password) return { ok: false, error: "credentials_in_url_not_allowed" };
  if (u.port && !["80", "443"].includes(u.port)) return { ok: false, error: "non_default_port_not_allowed" };
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    return { ok: false, error: "host_not_allowed" };
  }
  if (net.isIP(host) && isPrivateIp(host)) return { ok: false, error: "host_not_allowed" };
  if (u.toString().length > 2000) return { ok: false, error: "url_too_long" };
  return { ok: true, url: u };
}

export async function assertPublicHost(hostname, lookup = dns.promises.lookup) {
  const r = await resolvePublicAddress(hostname, lookup);
  return r.ok;
}

export const DNS_TIMEOUT_MS = 3000;

function withDeadline(promise, ms, code) {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(code)), Math.max(1, ms)); });
  return Promise.race([promise, timer]).finally(() => clearTimeout(t));
}

// Resolve once and validate every answer. Returns the single address the
// connection must be pinned to, so the socket never resolves the name again.
export async function resolvePublicAddress(hostname, lookup = dns.promises.lookup, timeoutMs = DNS_TIMEOUT_MS) {
  const host = String(hostname || "").replace(/^\[|\]$/g, "");
  if (!host) return { ok: false, error: "host_not_allowed" };
  if (net.isIP(host)) return isPrivateIp(host) ? { ok: false, error: "host_not_allowed" } : { ok: true, address: host };
  let addrs;
  try {
    addrs = await withDeadline(Promise.resolve().then(() => lookup(host, { all: true, verbatim: true })), timeoutMs, "dns_timeout");
  } catch (e) {
    return { ok: false, error: String(e && e.message) === "dns_timeout" ? "dns_timeout" : "dns_failed" };
  }
  if (!Array.isArray(addrs) || addrs.length === 0) return { ok: false, error: "dns_failed" };
  if (!addrs.every((a) => a && a.address && !isPrivateIp(a.address))) return { ok: false, error: "host_not_allowed" };
  return { ok: true, address: String(addrs[0].address) };
}

// dns.lookup-compatible callback that always answers with the validated address.
export function pinnedLookup(address) {
  const family = net.isIP(address) || 4;
  return function lookup(_hostname, options, callback) {
    if (typeof options === "function") { callback = options; options = {}; }
    if (options && options.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  };
}

function toHeaderObject(h) {
  const out = {};
  if (!h) return out;
  if (typeof h.forEach === "function" && typeof h.append === "function") h.forEach((v, k) => { out[k] = v; });
  else if (Array.isArray(h)) for (const [k, v] of h) out[k] = v;
  else Object.assign(out, h);
  if (!Object.keys(out).some((k) => k.toLowerCase() === "accept-encoding")) out["accept-encoding"] = "identity";
  return out;
}

function incomingHeaders(res) {
  const h = new Headers();
  for (const [k, v] of Object.entries(res.headers || {})) {
    if (v == null) continue;
    if (Array.isArray(v)) { for (const x of v) h.append(k, String(x)); }
    else h.set(k, String(v));
  }
  return h;
}

// HTTP(S) request whose socket connects only to "address" (custom lookup),
// while Host, SNI and certificate checks keep the original hostname.
export function requestPinned(url, init = {}, address) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "http:" ? http : https;
    const hostname = u.hostname.replace(/^\[|\]$/g, "");
    const method = String(init.method || "GET").toUpperCase();
    const req = lib.request({
      protocol: u.protocol,
      hostname,
      port: u.port || (u.protocol === "http:" ? 80 : 443),
      path: u.pathname + u.search,
      method,
      headers: toHeaderObject(init.headers),
      lookup: pinnedLookup(address),
      ...(net.isIP(hostname) ? {} : { servername: hostname }),
      signal: init.signal,
    }, (res) => {
      const status = res.statusCode || 502;
      const noBody = method === "HEAD" || status === 204 || status === 205 || status === 304 || status < 200;
      if (noBody) res.resume();
      try {
        resolve(new Response(noBody ? null : Readable.toWeb(res), { status, statusText: res.statusMessage || "", headers: incomingHeaders(res) }));
      } catch (e) { reject(e); }
    });
    req.on("error", reject);
    req.end();
  });
}

// Fetch one URL (no redirect following) pinned to the address validated for it.
// deps.fetch, when it is an injected test double, is called instead of the
// socket; the DNS validation still runs first. Production passes global fetch.
export async function pinnedFetch(url, init = {}, deps = {}) {
  const lookup = deps.lookup || dns.promises.lookup;
  const p = parsePublicUrl(url);
  if (!p.ok) throw new Error(p.error);
  const budget = deps.dnsTimeoutMs ? Math.min(DNS_TIMEOUT_MS, deps.dnsTimeoutMs) : DNS_TIMEOUT_MS;
  const resolved = await resolvePublicAddress(p.url.hostname, lookup, budget);
  if (!resolved.ok) throw new Error(resolved.error === "dns_timeout" ? "upstream_timeout" : resolved.error);
  const fetchImpl = deps.fetch;
  if (typeof fetchImpl === "function" && fetchImpl !== NATIVE_FETCH) {
    return fetchImpl(p.url.toString(), { ...init, redirect: "manual" });
  }
  return requestPinned(p.url.toString(), init, resolved.address);
}

function isTimeoutError(e) {
  const name = String(e && e.name || "");
  const msg = String(e && e.message || e || "");
  return name === "TimeoutError" || name === "AbortError" || /aborted|timeout/i.test(msg);
}

// Returns { response, finalUrl, hops } or throws Error(code)
// Every hop (including redirects) is resolved once, validated, and connected
// only to that validated address.
export async function guardedFetch(rawUrl, init = {}, deps = {}) {
  const deadlineMs = Math.min(Number(deps.deadlineMs || deps.timeoutMs || UPSTREAM_DEADLINE_MS) || UPSTREAM_DEADLINE_MS, UPSTREAM_DEADLINE_MS);
  const started = Date.now();
  let current = rawUrl;
  for (let hop = 0; hop <= 3; hop++) {
    const remaining = deadlineMs - (Date.now() - started);
    if (remaining <= 0) throw new Error("upstream_timeout");
    const p = parsePublicUrl(current);
    if (!p.ok) throw new Error(p.error);
    let r;
    try {
      const signal = init.signal || AbortSignal.timeout(remaining);
      r = await pinnedFetch(p.url.toString(), { ...init, signal, redirect: "manual" }, { ...deps, dnsTimeoutMs: remaining });
    } catch (e) {
      if (isTimeoutError(e)) throw new Error("upstream_timeout");
      throw e;
    }
    if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.get("location")) {
      current = new URL(r.headers.get("location"), p.url).toString();
      continue;
    }
    return { response: r, finalUrl: p.url.toString(), hops: hop };
  }
  throw new Error("too_many_redirects");
}
