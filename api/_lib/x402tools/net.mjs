// Outbound fetch guard for tools that take a user-supplied URL (SSRF protection):
// http/https only, default ports only, no credentials, hostname must resolve to public IPs only,
// redirects followed manually (max 3) and re-checked at every hop.
import dns from "node:dns";
import net from "node:net";
import { isPrivateIp, UPSTREAM_DEADLINE_MS } from "../ssrf-guard.mjs";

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
  const host = String(hostname || "").replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return !isPrivateIp(host);
  const addrs = await lookup(host, { all: true, verbatim: true });
  return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
}

function isTimeoutError(e) {
  const name = String(e && e.name || "");
  const msg = String(e && e.message || e || "");
  return name === "TimeoutError" || name === "AbortError" || /aborted|timeout/i.test(msg);
}

// Returns { response, finalUrl, hops } or throws Error(code)
export async function guardedFetch(rawUrl, init = {}, deps = {}) {
  const fetchImpl = deps.fetch || fetch;
  const lookup = deps.lookup || dns.promises.lookup;
  const deadlineMs = Math.min(Number(deps.deadlineMs || deps.timeoutMs || UPSTREAM_DEADLINE_MS) || UPSTREAM_DEADLINE_MS, UPSTREAM_DEADLINE_MS);
  const started = Date.now();
  let current = rawUrl;
  for (let hop = 0; hop <= 3; hop++) {
    const remaining = deadlineMs - (Date.now() - started);
    if (remaining <= 0) throw new Error("upstream_timeout");
    const p = parsePublicUrl(current);
    if (!p.ok) throw new Error(p.error);
    let okHost;
    try { okHost = await assertPublicHost(p.url.hostname, lookup); } catch { throw new Error("dns_failed"); }
    if (!okHost) throw new Error("host_not_allowed");
    let r;
    try {
      const signal = init.signal || AbortSignal.timeout(remaining);
      r = await fetchImpl(p.url.toString(), { ...init, signal, redirect: "manual" });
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
