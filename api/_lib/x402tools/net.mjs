// Outbound fetch guard for tools that take a user-supplied URL (SSRF protection):
// http/https only, default ports only, no credentials, hostname must resolve to public IPs only,
// redirects followed manually (max 3) and re-checked at every hop.
import dns from "node:dns";
import net from "node:net";

const PRIVATE_V4 = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
function v4ToInt(ip) {
  return ip.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;
}
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const n = v4ToInt(ip);
    return PRIVATE_V4.some(([base, bits]) => (n >>> (32 - bits)) === (v4ToInt(base) >>> (32 - bits)));
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === "::" || l === "::1") return true;
    if (l.startsWith("::ffff:")) return isPrivateIp(l.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(l);
  }
  return true;
}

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
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return !isPrivateIp(host);
  const addrs = await lookup(host, { all: true, verbatim: true });
  return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
}

// Returns { response, finalUrl, hops } or throws Error(code)
export async function guardedFetch(rawUrl, init = {}, deps = {}) {
  const fetchImpl = deps.fetch || fetch;
  const lookup = deps.lookup || dns.promises.lookup;
  let current = rawUrl;
  for (let hop = 0; hop <= 3; hop++) {
    const p = parsePublicUrl(current);
    if (!p.ok) throw new Error(p.error);
    let okHost;
    try { okHost = await assertPublicHost(p.url.hostname, lookup); } catch { throw new Error("dns_failed"); }
    if (!okHost) throw new Error("host_not_allowed");
    const r = await fetchImpl(p.url.toString(), { ...init, redirect: "manual" });
    if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.get("location")) {
      current = new URL(r.headers.get("location"), p.url).toString();
      continue;
    }
    return { response: r, finalUrl: p.url.toString(), hops: hop };
  }
  throw new Error("too_many_redirects");
}
