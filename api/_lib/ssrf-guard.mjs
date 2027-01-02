// SSRF guard for tools that fetch caller-supplied URLs.
// Rules: http/https only, no explicit non-default ports, no credentials in URL,
// every resolved IP (initial + each redirect hop, IPv4+IPv6) must be public.
import net from "node:net";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";

// Bound DNS resolution so a hanging resolver cannot hold a paid request (or an
// MCP batch that already settled an earlier item) past the function limit.
export const DNS_TIMEOUT_MS = 3000;
function withDnsTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("dns_timeout")), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata.google.internal"]);
export const UPSTREAM_DEADLINE_MS = 5000;

function ipv4ToInt(ip) {
  return ip.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;
}

function isPrivateIpv4(ip) {
  if (!net.isIPv4(ip)) return true;
  const n = ipv4ToInt(ip);
  const inCidr = (base, bits) => (n >>> (32 - bits)) === (ipv4ToInt(base) >>> (32 - bits));
  return (
    inCidr("0.0.0.0", 8) ||
    inCidr("10.0.0.0", 8) ||
    inCidr("100.64.0.0", 10) ||
    inCidr("127.0.0.0", 8) ||
    inCidr("169.254.0.0", 16) ||
    inCidr("172.16.0.0", 12) ||
    inCidr("192.0.0.0", 24) ||
    inCidr("192.168.0.0", 16) ||
    inCidr("198.18.0.0", 15) ||
    inCidr("224.0.0.0", 4) ||
    inCidr("240.0.0.0", 4)
  );
}

function parseHextet(part) {
  if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
  return parseInt(part, 16);
}

// Expand any IPv6 textual form (including dotted IPv4 tails) to 8 hextets.
export function expandIpv6(ip) {
  let s = String(ip || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!s) return null;
  const dotted = s.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    if (!net.isIPv4(dotted[2])) return null;
    const n = ipv4ToInt(dotted[2]);
    s = dotted[1] + ((n >>> 16) & 0xffff).toString(16) + ":" + (n & 0xffff).toString(16);
  }
  if ((s.match(/::/g) || []).length > 1) return null;
  let head;
  let tail;
  if (s.includes("::")) {
    const [a, b] = s.split("::");
    head = a ? a.split(":") : [];
    tail = b ? b.split(":") : [];
  } else {
    head = s.split(":");
    tail = [];
  }
  if (head.some((p) => p === "") || tail.some((p) => p === "")) return null;
  const fill = 8 - head.length - tail.length;
  if (s.includes("::")) {
    if (fill < 0) return null;
  } else if (head.length !== 8) {
    return null;
  }
  const parts = s.includes("::") ? [...head, ...Array(fill).fill("0"), ...tail] : head;
  if (parts.length !== 8) return null;
  const hextets = parts.map(parseHextet);
  if (hextets.some((h) => h === null)) return null;
  return hextets;
}

function ipv4FromHextets(hi, lo) {
  return [(hi >>> 8) & 0xff, hi & 0xff, (lo >>> 8) & 0xff, lo & 0xff].join(".");
}

function isPrivateIpv6(ip) {
  const h = expandIpv6(ip);
  if (!h) return true; // fail closed on unknown / unparseable forms
  const [a, b, c, d, e, f, g, i] = h;
  if (h.every((x) => x === 0)) return true; // ::
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0 && g === 0 && i === 1) return true; // ::1
  if ((a & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((a & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((a & 0xff00) === 0xff00) return true; // multicast
  // IPv4-mapped ::ffff:0:0/96 (dotted or hex)
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0xffff) {
    return isPrivateIpv4(ipv4FromHextets(g, i));
  }
  // IPv4-translated / unknown mapped ::ffff:0:0:0/96 style
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0xffff && f === 0) {
    return isPrivateIpv4(ipv4FromHextets(g, i));
  }
  // Deprecated IPv4-compatible ::/96 (except :: and ::1 already handled)
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0) {
    return isPrivateIpv4(ipv4FromHextets(g, i));
  }
  // NAT64 well-known prefix 64:ff9b::/96
  if (a === 0x64 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0) {
    return isPrivateIpv4(ipv4FromHextets(g, i));
  }
  // NAT64 local-use 64:ff9b:1::/48
  if (a === 0x64 && b === 0xff9b && c === 1) return true;
  // 6to4 2002::/16 and Teredo 2001:0::/32 can embed private IPv4 (QA #181 P2, 2 Jan 2027).
  if (a === 0x2002) return true;
  if (a === 0x2001 && b === 0) return true;
  return false;
}

export function isPrivateIp(ip) {
  const raw = String(ip || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIPv4(raw)) return isPrivateIpv4(raw);
  if (net.isIPv6(raw) || raw.includes(":")) return isPrivateIpv6(raw);
  return true;
}

export function hostNotAllowedError(code = "host_not_allowed") {
  const err = new Error(code);
  err.status = 400;
  err.code = code;
  return err;
}

export async function assertPublicHttpUrl(raw, lookup = dns.promises.lookup) {
  let u;
  try { u = new URL(String(raw)); } catch { throw new Error("invalid_url"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("blocked_url_scheme");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("blocked_url_port");
  if (u.username || u.password) throw new Error("blocked_url_credentials");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw hostNotAllowedError("host_not_allowed");
  }
  if (net.isIP(host) && isPrivateIp(host)) throw hostNotAllowedError("host_not_allowed");
  let addrs;
  if (net.isIP(host)) addrs = [host];
  else {
    try {
      const found = await withDnsTimeout(Promise.resolve().then(() => lookup(host, { all: true, verbatim: true })), DNS_TIMEOUT_MS);
      addrs = (found || []).map((x) => x.address || x);
    } catch {
      throw new Error("dns_failure");
    }
    if (!addrs.length) throw new Error("dns_failure");
  }
  const bad = addrs.find(isPrivateIp);
  if (bad) throw hostNotAllowedError("host_not_allowed");
  return u.toString();
}

function withDeadline(init = {}, deadlineMs = UPSTREAM_DEADLINE_MS) {
  const timeout = AbortSignal.timeout(deadlineMs);
  if (!init.signal) return { ...init, signal: timeout };
  if (typeof AbortSignal.any === "function") return { ...init, signal: AbortSignal.any([init.signal, timeout]) };
  return { ...init, signal: timeout };
}

function isTimeoutError(e) {
  const name = String(e && e.name || "");
  const msg = String(e && e.message || e || "");
  return name === "TimeoutError" || name === "AbortError" || /aborted|timeout/i.test(msg);
}

// fetch with per-hop validation; redirect: "manual" so a 302 to localhost cannot slip through.
// DNS pinning (QA #181 P1, 2 Jan 2027): the hostname is resolved ONCE per hop, every answer is
// validated, and the socket connects only to that validated address (custom lookup), so a
// rebinding name cannot answer public for the check and private for the connection.
// Host header, TLS SNI and certificate checks keep the original hostname.
const NATIVE_FETCH = globalThis.fetch;
let guardTestTransport = null;
// Test hook: replaces the pinned socket transport (never DNS/URL validation). Unset in production.
export function setGuardedFetchTransportForTests(fn) { guardTestTransport = typeof fn === "function" ? fn : null; }
function pinnedLookupFor(address) {
  const family = net.isIP(address) || 4;
  return function lookup(_hostname, options, callback) {
    if (typeof options === "function") { callback = options; options = {}; }
    if (options && options.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  };
}
function headersToObject(h) {
  const out = {};
  if (!h) return out;
  if (typeof h.forEach === "function" && typeof h.append === "function") h.forEach((v, k) => { out[k] = v; });
  else if (Array.isArray(h)) for (const [k, v] of h) out[k] = v;
  else Object.assign(out, h);
  return out;
}
async function bodyToBuffer(body) {
  if (body == null) return null;
  if (typeof body === "string") return Buffer.from(body);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (typeof body === "object" && typeof body.getReader !== "function" && typeof body.toString === "function" && body.constructor && body.constructor.name === "URLSearchParams") return Buffer.from(body.toString());
  return Buffer.from(await new Response(body).arrayBuffer());
}
async function resolvePinnedAddress(clean, lookup) {
  const u = new URL(clean);
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return host;
  let addrs;
  try {
    const found = await withDnsTimeout(Promise.resolve().then(() => lookup(host, { all: true, verbatim: true })), DNS_TIMEOUT_MS);
    addrs = (found || []).map((x) => x.address || x);
  } catch {
    throw new Error("dns_failure");
  }
  if (!addrs.length) throw new Error("dns_failure");
  if (addrs.some(isPrivateIp)) throw hostNotAllowedError("host_not_allowed");
  return String(addrs[0]);
}
async function pinnedRequest(clean, init, address) {
  const u = new URL(clean);
  const lib = u.protocol === "http:" ? http : https;
  const hostname = u.hostname.replace(/^\[|\]$/g, "");
  const method = String(init.method || "GET").toUpperCase();
  const payload = await bodyToBuffer(init.body);
  return new Promise((resolve, reject) => {
    const req = lib.request({
      protocol: u.protocol,
      hostname,
      port: u.port || (u.protocol === "http:" ? 80 : 443),
      path: u.pathname + u.search,
      method,
      headers: headersToObject(init.headers),
      lookup: pinnedLookupFor(address),
      agent: false,
      ...(net.isIP(hostname) ? {} : { servername: hostname }),
      signal: init.signal,
    }, (res) => {
      const status = res.statusCode || 502;
      const noBody = method === "HEAD" || status === 204 || status === 205 || status === 304;
      if (noBody) res.resume();
      const headers = new Headers();
      for (const [k, v] of Object.entries(res.headers || {})) {
        if (v == null) continue;
        if (Array.isArray(v)) for (const x of v) headers.append(k, String(x));
        else headers.set(k, String(v));
      }
      try { resolve(new Response(noBody ? null : Readable.toWeb(res), { status, statusText: res.statusMessage || "", headers })); }
      catch (e) { reject(e); }
    });
    req.on("error", reject);
    if (payload) req.end(payload); else req.end();
  });
}
export async function guardedFetch(rawUrl, init = {}, { maxRedirects = 4, deadlineMs = UPSTREAM_DEADLINE_MS, lookup } = {}) {
  deadlineMs = Math.min(Number(deadlineMs) || UPSTREAM_DEADLINE_MS, UPSTREAM_DEADLINE_MS);
  const started = Date.now();
  const lk = lookup || dns.promises.lookup;
  let current = String(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remaining = deadlineMs - (Date.now() - started);
    if (remaining <= 0) {
      const err = new Error("upstream_timeout");
      err.status = 424;
      throw err;
    }
    const clean = await assertPublicHttpUrl(current, lk);
    // Pin to the address validated for this hop (second resolution, same validator, mixed answers refused).
    const address = await resolvePinnedAddress(clean, lk);
    let res;
    try {
      const opts = { ...withDeadline(init, remaining), redirect: "manual" };
      if (guardTestTransport) res = await guardTestTransport(clean, opts, address);
      else if (globalThis.fetch !== NATIVE_FETCH) res = await fetch(clean, opts); // test double replaced fetch
      else res = await pinnedRequest(clean, opts, address);
    } catch (e) {
      if (isTimeoutError(e)) {
        const err = new Error("upstream_timeout");
        err.status = 424;
        throw err;
      }
      throw e;
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      current = new URL(loc, clean).toString();
      try { res.body?.cancel(); } catch {}
      continue;
    }
    return res;
  }
  throw new Error("too_many_redirects");
}

export const PROD_FETCH_SYM = Symbol.for("sipiteno.prod_fetch");

export function assertNotLiteralPrivateHost(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl)); } catch { throw hostNotAllowedError("host_not_allowed"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw hostNotAllowedError("host_not_allowed");
  if (u.username || u.password) throw hostNotAllowedError("host_not_allowed");
  if (u.port && !((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443"))) {
    throw hostNotAllowedError("host_not_allowed");
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw hostNotAllowedError("host_not_allowed");
  }
  const bare = host.replace(/^\[|\]$/g, "");
  if (net.isIP(bare) && isPrivateIp(bare)) throw hostNotAllowedError("host_not_allowed");
  return u.toString();
}

export function wrapFetch(fetchImpl, opts = {}) {
  const isProd = fetchImpl === globalThis.fetch || Boolean(fetchImpl && fetchImpl[PROD_FETCH_SYM]);
  if (isProd) return (url, init) => guardedFetch(url, init, opts);
  return async (url, init) => {
    assertNotLiteralPrivateHost(url);
    return fetchImpl(url, init);
  };
}

export function mapGuardError(e) {
  const msg = String((e && (e.code || e.message)) || e || "");
  if (msg === "host_not_allowed" || msg === "blocked_private_address" || msg === "blocked_url_host") {
    return { ok: false, status: 400, error: "host_not_allowed" };
  }
  if (msg === "upstream_timeout") return { ok: false, status: 424, error: "upstream_timeout" };
  return null;
}
