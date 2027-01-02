// x402-ssl-expiry-verdict: premium verdict on "will this TLS cert break
// an agent mid-run?" Agents run hour-long jobs against API hosts and a
// cert that expires tomorrow hard-fails the job with an opaque TLS error.
// Opens a real TLS connection to host:port (default 443), reads the peer
// certificate and reports days left, issuer, subject and protocol. One
// ok / warn / expired answer: expired fails, under 14 days warns
// (owner-set threshold). Explicit connection errors - never guessed.
// Charged only when the TLS handshake completes. $0.05 USDC on Base.
// Preview at /api/x402/x402-ssl-expiry-verdict-preview.

import tls from "node:tls";
import dns from "node:dns";
import net from "node:net";
// SSRF guard (2 Jan 2027 API quality sweep): never open TLS to loopback/private/link-local addresses.
import { isPrivateIp } from "../ssrf-guard.mjs";

const WARN_DAYS = 14;
export const TLS_PORTS = new Set([443, 8443, 465, 587, 993, 995, 636, 989, 990, 5061]);

// address = the IP validated by DNS just before; the socket connects to it directly so the
// name is never resolved a second time (DNS rebinding, QA #181 P1). SNI keeps the hostname.
function probeTls(host, port, timeoutMs, address = host) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: address, port, servername: host,
      // Verification intentionally off: this tool's JOB is to report an expired,
      // self-signed or mis-issued certificate, which a verifying handshake would
      // abort before we can read. We never tunnel traffic through this socket -
      // it reads the peer certificate and closes, so there is no MITM surface.
      rejectUnauthorized: false, timeout: timeoutMs }, () => {
      const cert = socket.getPeerCertificate();
      const protocol = socket.getProtocol();
      socket.destroy();
      if (!cert || cert.subject === undefined) resolve({ ok: false, error: "no_certificate" });
      else resolve({ ok: true, cert, protocol });
    });
    socket.on("error", (e) => resolve({ ok: false, error: String(e && e.message || e).slice(0, 120) }));
    socket.on("timeout", () => { socket.destroy(); resolve({ ok: false, error: "tls_timeout" }); });
  });
}

export function sslExpiryVerdict(now, cert, protocol) {
  const validTo = cert.valid_to ? Date.parse(cert.valid_to + " UTC") : NaN;
  if (!Number.isFinite(validTo)) return { verdict: "warn", confidence: "medium", days_left: null, reason: "certificate valid_to date unreadable" };
  const daysLeft = Math.floor((validTo - now) / 86400000);
  if (daysLeft < 0) return { verdict: "expired", confidence: "high", days_left: daysLeft, reason: `certificate expired ${-daysLeft} days ago (${cert.valid_to})` };
  if (daysLeft <= WARN_DAYS) return { verdict: "warn", confidence: "high", days_left: daysLeft, reason: `certificate expires in ${daysLeft} days (${cert.valid_to}) - renew before it breaks running agents` };
  return { verdict: "ok", confidence: "high", days_left: daysLeft, reason: `certificate valid for ${daysLeft} more days (${cert.valid_to})` };
}

export const sslExpiryVerdictTool = {
  slug: "x402-ssl-expiry-verdict",
  path: "/api/x402/x402-ssl-expiry-verdict",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno x402 SSL Expiry Verdict",
  tags: ["tls", "ssl", "certificate", "verdict", "agents", "uptime"],
  description:
    "Premium verdict on whether a host's TLS certificate will break a running agent: opens a real TLS handshake to host:port (default 443), reads the peer certificate and answers ok / warn / expired with days left, issuer, subject CN, protocol and renewal urgency (under 14 days warns). Connection failures are explicit errors, never guessed. Charged only when the handshake completes. $0.05 USDC on Base. Preview at /api/x402/x402-ssl-expiry-verdict-preview.",
  params: {
    host: { description: "Hostname to check (no scheme)", example: "api.example.com" },
    port: { description: "TLS port, default 443", example: "443" },
  },
  required: ["host"],
  exampleQuery: { host: "sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["ok", "warn", "expired"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      host: { type: "string" },
      port: { type: "number" },
      days_left: { type: "number" },
      valid_from: { type: "string" },
      valid_to: { type: "string" },
      issuer: { type: "string" },
      subject: { type: "string" },
      protocol: { type: "string" },
      reason: { type: "string" },
      headline: { type: "string" },
      checked_at: { type: "string" },
      error: { type: "string" },
    },
    required: ["verdict", "confidence", "host", "days_left", "reason", "headline", "checked_at"],
  },
  outputExample: {
    verdict: "ok",
    confidence: "high",
    host: "example.com",
    port: 443,
    days_left: 60,
    reason: "certificate valid for 60 more days (2027-02-21)",
    headline: "ok (high confidence): example.com - certificate valid for 60 more days",
    checked_at: "2026-12-23T00:00:00.000Z",
  },
  validate(q) {
    const host = String(q?.host || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
    if (!host) return { ok: false, error: "HOST_REQUIRED", hint: "?host=api.example.com" };
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) return { ok: false, error: "HOST_INVALID", hint: "bare hostname, e.g. api.example.com" };
    if (net.isIP(host) && isPrivateIp(host)) return { ok: false, error: "HOST_NOT_ALLOWED", hint: "public hosts only" };
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return { ok: false, error: "HOST_NOT_ALLOWED", hint: "public hosts only" };
    const port = parseInt(q?.port, 10) || 443;
    if (port < 1 || port > 65535) return { ok: false, error: "PORT_INVALID" };
    // Only well-known TLS ports (QA #181 P2): no arbitrary-port probing of public hosts.
    if (!TLS_PORTS.has(port)) return { ok: false, error: "PORT_NOT_ALLOWED", hint: `TLS ports only: ${[...TLS_PORTS].join(", ")}` };
    return { ok: true, value: { host, port } };
  },
  async run(v) {
    const now = Date.now();
    let pinnedAddress = v.host;
    try {
      const addrs = net.isIP(v.host) ? [{ address: v.host }] : await dns.promises.lookup(v.host, { all: true, verbatim: true });
      pinnedAddress = String(addrs[0] && addrs[0].address || "");
      if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
        return { ok: false, status: 400, error: "host_not_allowed", note: "no payment was taken", hint: "public hosts only" };
      }
    } catch {
      return { ok: false, status: 502, error: "dns_failure", note: "no payment was taken", hint: "host did not resolve" };
    }
    const res = await probeTls(v.host, v.port, 10000, pinnedAddress);
    if (!res.ok) {
      return { ok: false, status: 502, error: res.error, note: "no payment was taken", hint: "handshake failed - host down, no TLS on that port, or timeout" };
    }
    const v2 = sslExpiryVerdict(now, res.cert, res.protocol);
    return {
      ok: true,
      result: {
        verdict: v2.verdict,
        confidence: v2.confidence,
        host: v.host,
        port: v.port,
        days_left: v2.days_left,
        valid_from: res.cert.valid_from || null,
        valid_to: res.cert.valid_to || null,
        issuer: (res.cert.issuer && (res.cert.issuer.O || res.cert.issuer.CN)) || "unknown",
        subject: (res.cert.subject && res.cert.subject.CN) || v.host,
        protocol: res.protocol || "unknown",
        reason: v2.reason,
        headline: `${v2.verdict} (${v2.confidence} confidence): ${v.host} - ${v2.reason}`,
        checked_at: new Date(now).toISOString(),
      },
    };
  },
};
