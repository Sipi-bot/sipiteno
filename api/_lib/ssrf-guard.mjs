// SSRF guard for tools that fetch caller-supplied URLs.
// Rules: http/https only, no explicit non-default ports, no credentials in URL,
// every resolved IP (initial + each redirect hop, IPv4+IPv6) must be public.
import net from "node:net";
import dns from "node:dns";

const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata.google.internal"]);

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true; // private, loopback, this-network
    if (a === 169 && b === 254) return true; // link-local incl. cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // private
    if (a === 192 && b === 168) return true; // private
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast + reserved
    return false;
  }
  const s = ip.toLowerCase();
  if (s === "::" || s === "::1") return true; // unspecified, loopback
  if (s.startsWith("fe80") || s.startsWith("fc") || s.startsWith("fd")) return true; // link-local, unique-local
  if (s.startsWith("::ffff:")) return isPrivateIp(s.slice(7)); // IPv4-mapped
  if (s.startsWith("ff")) return true; // multicast
  return false;
}

export async function assertPublicHttpUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { throw new Error("invalid_url"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("blocked_url_scheme");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("blocked_url_port");
  if (u.username || u.password) throw new Error("blocked_url_credentials");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(host)) throw new Error("blocked_url_host");
  let addrs;
  if (net.isIP(host)) addrs = [host];
  else {
    addrs = await new Promise((resolve, reject) => {
      dns.lookup(host, { all: true, verbatim: true }, (e, a) => (e ? reject(new Error("dns_failure")) : resolve(a.map(x => x.address))));
    });
    if (!addrs.length) throw new Error("dns_failure");
  }
  const bad = addrs.find(isPrivateIp);
  if (bad) throw new Error("blocked_private_address");
  return u.toString();
}

// fetch with per-hop validation; redirect: "manual" so a 302 to localhost cannot slip through.
export async function guardedFetch(rawUrl, init = {}, { maxRedirects = 4 } = {}) {
  let current = String(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const clean = await assertPublicHttpUrl(current);
    const res = await fetch(clean, { ...init, redirect: "manual" });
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

// Returns a guarded fetch for production use; passes injected mocks through untouched (tests).
export function wrapFetch(fetchImpl) {
  return fetchImpl === globalThis.fetch ? guardedFetch : fetchImpl;
}
