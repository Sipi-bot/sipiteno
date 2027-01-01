// DNS-pinned outbound fetch for tools that fetch a caller-supplied URL.
// Based on the pinned transport from PR #138 (api/_lib/x402tools/net.mjs,
// c1ee623ab). Kept separate so other tools and open PR #138 are unchanged.
//
// Guarantees:
// - the hostname is resolved once and every answer is validated; the socket
//   connects only to that validated address (custom lookup), while Host,
//   TLS SNI (servername) and certificate verification keep the original name;
// - redirects are followed manually, each hop re-resolved and re-validated;
//   https->http downgrades are refused;
// - private, IPv4-mapped, IPv6 loopback and NAT64 (incl. private-embedded)
//   addresses are refused, as are mixed public/private DNS answers, DNS
//   failures, credentials in the URL and non-http(s) schemes;
// - fails closed: any guard error throws, no fallback to unguarded fetch.
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import net from "node:net";
import { isPrivateIp, expandIpv6, UPSTREAM_DEADLINE_MS } from "./ssrf-guard.mjs";

const MAX_DEADLINE_MS = 6000;

// Only native public IPv6 (global unicast) is allowed. Translation and
// tunneling prefixes (mapped, NAT64, 6to4, Teredo) are refused entirely.
function isBlockedAddress(ip) {
  if (typeof ip !== "string" || isPrivateIp(ip)) return true;
  const raw = ip.replace(/^\[|\]$/g, "");
  if (net.isIPv4(raw)) return false;
  const h = expandIpv6(raw);
  if (!h) return true;
  if ((h[0] & 0xe000) !== 0x2000) return true;
  if (h[0] === 0x2002) return true; // 6to4
  if (h[0] === 0x2001 && (h[1] === 0 || h[1] === 0x0db8)) return true; // Teredo, documentation
  if (h[0] === 0x2001 && (h[1] & 0xfff0) === 0x0010) return true; // deprecated ORCHID
  if (h[0] === 0x3fff && (h[1] & 0xf000) === 0) return true; // documentation
  return false;
}

export const DNS_TIMEOUT_MS = 3000;
export const MAX_REDIRECT_HOPS = 4;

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
  if (net.isIP(host) && isBlockedAddress(host)) return { ok: false, error: "host_not_allowed" };
  if (u.toString().length > 2000) return { ok: false, error: "url_too_long" };
  return { ok: true, url: u };
}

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
  if (net.isIP(host)) return isBlockedAddress(host) ? { ok: false, error: "host_not_allowed" } : { ok: true, address: host };
  let addrs;
  try {
    addrs = await withDeadline(Promise.resolve().then(() => lookup(host, { all: true, verbatim: true })), timeoutMs, "dns_timeout");
  } catch (e) {
    return { ok: false, error: String(e && e.message) === "dns_timeout" ? "dns_timeout" : "dns_failed" };
  }
  if (!Array.isArray(addrs) || addrs.length === 0) return { ok: false, error: "dns_failed" };
  // mixed answers (one public, one private) fail closed
  if (!addrs.every((a) => a && a.address && !isBlockedAddress(a.address))) return { ok: false, error: "host_not_allowed" };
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
      agent: false,
      rejectUnauthorized: true,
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

// Optional in-process fetch implementation for tests. Unset by default.
// URL validation, DNS validation and redirect checks still run before it.
let testFetch = null;
export function setPinnedFetchForTests(fetchImpl) {
  testFetch = typeof fetchImpl === "function" ? fetchImpl : null;
}

// Fetch one URL (no redirect following) pinned to the address validated for it.
export async function pinnedFetch(url, init = {}, deps = {}) {
  const lookup = deps.lookup || dns.promises.lookup;
  const p = parsePublicUrl(url);
  if (!p.ok) throw new Error(p.error);
  if (init.signal && init.signal.aborted) throw new Error("upstream_timeout");
  const budget = deps.dnsTimeoutMs ? Math.min(DNS_TIMEOUT_MS, deps.dnsTimeoutMs) : DNS_TIMEOUT_MS;
  const resolved = await resolvePublicAddress(p.url.hostname, lookup, budget);
  if (!resolved.ok) throw new Error(resolved.error === "dns_timeout" ? "upstream_timeout" : resolved.error);
  if (init.signal && init.signal.aborted) throw new Error("upstream_timeout");
  if (testFetch) return testFetch(p.url.toString(), init);
  return requestPinned(p.url.toString(), init, resolved.address);
}

function isTimeoutError(e) {
  const name = String(e && e.name || "");
  const msg = String(e && e.message || e || "");
  return name === "TimeoutError" || name === "AbortError" || /aborted|timeout/i.test(msg);
}

// Follow redirects (public hosts allowed) with per-hop DNS resolution,
// validation and pinning. Refuses https->http downgrades. Returns the final
// Response; every failure throws so callers fail closed.
export async function pinnedRedirectFetch(rawUrl, init = {}, deps = {}) {
  const deadlineMs = Math.min(Number(deps.deadlineMs || deps.timeoutMs || UPSTREAM_DEADLINE_MS) || UPSTREAM_DEADLINE_MS, MAX_DEADLINE_MS);
  const started = Date.now();
  let current = String(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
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
    const loc = r.headers.get("location");
    if ([301, 302, 303, 307, 308].includes(r.status) && loc) {
      try { if (r.body) r.body.cancel().catch(() => {}); } catch { /* ignore */ }
      if (hop === MAX_REDIRECT_HOPS) throw new Error("too_many_redirects");
      const next = new URL(loc, p.url);
      const np = parsePublicUrl(next.toString());
      if (!np.ok) throw new Error(np.error);
      if (p.url.protocol === "https:" && np.url.protocol === "http:") throw new Error("https_downgrade_redirect");
      current = np.url.toString();
      continue;
    }
    return r;
  }
  throw new Error("too_many_redirects");
}
