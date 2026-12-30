import { configuredPayTo } from "../pay-to.mjs";
// Shared helpers for Wave 2 agentic clone tools.
// SSRF fetch uses the repo guard in net.mjs (per-hop DNS, private ranges, redirects).
import net from "node:net";
import dns from "node:dns";
import { guardedFetch as repoGuardedFetch } from "./net.mjs";

export const UA = "SipitenoBot/1.0 (+https://sipiteno.com)";
export const PAY_TO = configuredPayTo();
export const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const USDC_BSC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  const l = String(ip).toLowerCase();
  if (l === "::" || l === "::1") return true;
  if (l.startsWith("::ffff:")) {
    const rest = l.slice(7);
    if (net.isIPv4(rest)) return isPrivateIp(rest);
    // URL parser normalises [::ffff:127.0.0.1] to hex form ::ffff:7f00:1 (fixed 24 Dec 2026, API quality audit).
    const m = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
    if (m) { const hi = parseInt(m[1], 16), lo = parseInt(m[2], 16); return isPrivateIp([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join(".")); }
    return true; // unknown mapped form: fail closed
  }
  // NAT64 well-known prefix 64:ff9b::/96 embedding an IPv4 address.
  const n = /^64:ff9b::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(l);
  if (n) { const hi = parseInt(n[1], 16), lo = parseInt(n[2], 16); return isPrivateIp([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join(".")); }
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(l);
}

export const DOMAIN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

// Accepts "Example.COM", "https://example.com/path", "example.com." ; returns punycode ASCII domain or null.
export function cleanDomain(raw) {
  let d = String(raw ?? "").trim().toLowerCase();
  if (!d) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(d)) {
    try { d = new URL(d).hostname; } catch { return null; }
  } else {
    d = d.replace(/[/?#].*$/, "");
  }
  d = d.replace(/\.$/, "");
  if (/[:@\s]/.test(d)) return null;
  if (/[^\x00-\x7f]/.test(d)) {
    try { d = new URL("http://" + d).hostname; } catch { return null; }
  }
  if (net.isIP(d)) return null;
  if (/\.(localhost|local|internal|lan|home|arpa|intranet)$/.test(d)) return null;
  return DOMAIN_RE.test(d) ? d : null;
}

export function parsePublicUrl(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return { ok: false, error: "missing_url" };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s;
  let u;
  try { u = new URL(s); } catch { return { ok: false, error: "invalid_url" }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: "only_http_or_https" };
  if (u.username || u.password) return { ok: false, error: "credentials_in_url_not_allowed" };
  if (u.port && !["80", "443"].includes(u.port)) return { ok: false, error: "non_default_port_not_allowed" };
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || /\.(localhost|internal|local)$/.test(host)) return { ok: false, error: "host_not_allowed" };
  if (net.isIP(host) && isPrivateIp(host)) return { ok: false, error: "host_not_allowed" };
  if (!net.isIP(host) && !host.includes(".")) return { ok: false, error: "host_not_allowed" };
  if (u.toString().length > 2000) return { ok: false, error: "url_too_long" };
  u.hash = "";
  return { ok: true, url: u };
}

function isBenchmarkIp(ip) { if (!net.isIPv4(ip)) return false; const [a, b] = ip.split(".").map(Number); return a === 198 && (b === 18 || b === 19); }

// Resolve the real public A/AAAA records over DoH (used only when the local resolver
// returns RFC 2544 benchmark addresses, e.g. a sandbox egress proxy on the build box).
async function dohAddresses(host) {
  const out = [];
  for (const t of ["A", "AAAA"]) {
    try { const r = await doh(host, t); out.push(...r.answers.map((a) => a.data)); } catch {}
  }
  return out;
}

export async function assertPublicHost(hostname, lookup = dns.promises.lookup) {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return !isPrivateIp(host);
  const addrs = await lookup(host, { all: true, verbatim: true });
  if (!addrs.length) return false;
  if (addrs.every((a) => isBenchmarkIp(a.address))) {
    const real = await dohAddresses(host);
    return real.length > 0 && real.every((ip) => !isPrivateIp(ip));
  }
  return addrs.every((a) => !isPrivateIp(a.address));
}

// Per-hop SSRF-checked fetch via the repo guard. timeoutMs maps to deadlineMs.
export async function guardedFetch(rawUrl, init = {}, deps = {}) {
  return repoGuardedFetch(rawUrl, init, {
    fetch: deps.fetch,
    lookup: deps.lookup,
    deadlineMs: Math.min(Number(deps.deadlineMs || deps.timeoutMs || 5000) || 5000, 5000),
  });
}

// Read a body with a hard byte cap. Returns { text, bytes, truncated }.
export async function readCapped(response, maxBytes = 1_500_000) {
  if (!response.body || typeof response.body.getReader !== "function") {
    const t = await response.text();
    return { text: t.slice(0, maxBytes), bytes: Buffer.byteLength(t), truncated: Buffer.byteLength(t) > maxBytes };
  }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    bytes += value.byteLength;
    if (bytes >= maxBytes) { truncated = true; try { await reader.cancel(); } catch {} break; }
  }
  const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return { text: buf.subarray(0, maxBytes).toString("utf8"), bytes, truncated };
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeEntities(s) {
  return String(s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

// Parse attributes of a single tag body into a lowercase-keyed object.
export function parseAttrs(tagSrc) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  const src = String(tagSrc).replace(/^<\/?[a-zA-Z0-9-]+/, "").replace(/\/?>$/, "");
  while ((m = re.exec(src))) {
    const k = m[1].toLowerCase();
    if (k in attrs) continue;
    attrs[k] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

// Iterate start tags of given names: yields { tag, attrs, index, raw, selfClosing }.
export function* tags(html, names) {
  const re = new RegExp("<(" + names.join("|") + ")\\b([^>]*)>", "gi");
  let m;
  while ((m = re.exec(html))) {
    yield { tag: m[1].toLowerCase(), attrs: parseAttrs(m[0]), index: m.index, raw: m[0] };
  }
}

// Inner HTML of an element starting at openTagEnd, matching nested same-name tags.
export function innerHtml(html, tag, openEnd) {
  const re = new RegExp("</?" + tag + "\\b[^>]*>", "gi");
  re.lastIndex = openEnd;
  let depth = 1;
  let m;
  while ((m = re.exec(html))) {
    if (m[0][1] === "/") { depth--; if (depth === 0) return html.slice(openEnd, m.index); }
    else if (!/\/>$/.test(m[0])) depth++;
  }
  return html.slice(openEnd, Math.min(html.length, openEnd + 2000));
}

export function stripTags(html) {
  return decodeEntities(String(html ?? "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

// DNS-over-HTTPS JSON. Returns { status, answers:[{type,data}] }. Throws on total failure.
const TYPES = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28 };
export async function doh(name, type, deps = {}) {
  const fetchImpl = deps.fetch || fetch;
  const urls = [
    "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(name) + "&type=" + type,
    "https://dns.google/resolve?name=" + encodeURIComponent(name) + "&type=" + type,
  ];
  let lastErr;
  for (const u of urls) {
    try {
      const r = await fetchImpl(u, { headers: { Accept: "application/dns-json", "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) { lastErr = new Error("doh_http_" + r.status); continue; }
      const j = await r.json();
      if (typeof j.Status !== "number") { lastErr = new Error("doh_bad_json"); continue; }
      const answers = (j.Answer || []).filter((a) => a.type === TYPES[type]).map((a) => ({ type, data: String(a.data) }));
      return { status: j.Status, answers };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("doh_failed");
}

// v2 PAYMENT-REQUIRED challenge + Bazaar discovery extension, matching the live
// sipiteno.com shape observed on /api/x402/vendor-legal-audit (23 Dec 2026).
export function buildChallenge(tool) {
  const atomic = Math.round(Number(tool.priceLabel) * 1e6);
  const props = {};
  for (const [name, p] of Object.entries(tool.params)) {
    const s = { type: p.type || "string", description: p.description };
    if (p.enum) s.enum = p.enum;
    if (p.pattern) s.pattern = p.pattern;
    props[name] = s;
  }
  const resource = {
    url: "https://sipiteno.com" + tool.path,
    description: tool.description,
    mimeType: "application/json",
    serviceName: tool.serviceName,
    tags: tool.tags,
  };
  const accepts = [
    { scheme: "exact", network: "eip155:8453", amount: String(atomic), asset: USDC_BASE, payTo: PAY_TO, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } },
    { scheme: "exact", network: "eip155:56", amount: String(BigInt(atomic) * 10n ** 12n), asset: USDC_BSC, payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { assetTransferMethod: "permit2" } },
  ];
  const bazaar = {
    info: { input: { type: "http", method: "GET", queryParams: tool.exampleInput }, output: { type: "json", example: tool.outputExample } },
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        input: {
          type: "object",
          properties: {
            type: { type: "string", const: "http" },
            method: { type: "string", enum: ["GET"] },
            queryParams: { type: "object", properties: props, required: tool.required || [], additionalProperties: false },
            headers: { type: "object", additionalProperties: { type: "string" } },
          },
          required: ["type", "method"],
          additionalProperties: false,
        },
        output: { type: "object", properties: { type: { type: "string" }, example: tool.outputSchema || { type: "object" } }, required: ["type"] },
      },
      required: ["input"],
    },
    tags: tool.tags,
  };
  return {
    x402Version: 2,
    error: "Payment required",
    description: tool.description,
    resource,
    accepts,
    extensions: { bazaar },
    mpp: {
      protocol: "MPP (Machine Payments Protocol) over Tempo",
      header: "WWW-Authenticate: Payment id=..., realm=\"sipiteno.com\", method=\"tempo\", intent=\"charge\", request=<base64>",
      note: "Emitted by api/_lib/x402-tempo.mjs in the repo; the clone does not mint MPP ids itself.",
      amount_micro_usd: String(atomic),
      tempo_chain_id: 4217,
    },
  };
}

export function paymentRequiredHeaders(tool) {
  const ch = buildChallenge(tool);
  const slim = { x402Version: 2, resource: { url: ch.resource.url, mimeType: "application/json" }, accepts: ch.accepts };
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED,PAYMENT-RESPONSE,X-PAYMENT-RESPONSE,WWW-Authenticate",
    "PAYMENT-REQUIRED": Buffer.from(JSON.stringify(slim)).toString("base64"),
  };
}

// Standalone Vercel-style handler for local testing and review. In production the
// repo's servePaid() owns payment verification and settlement; this wrapper only
// reproduces the unpaid 402 contract and the paid-path result/fail-closed contract
// (deps.paid === true simulates a verified payment so tests can exercise run()).
export function makeHandler(tool) {
  return async function handler(req, res, deps = {}) {
    const method = String(req.method || "GET").toUpperCase();
    const send = (status, body, headers = {}) => {
      res.statusCode = status;
      const h = { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", ...headers };
      for (const [k, v] of Object.entries(h)) res.setHeader(k, v);
      res.end(JSON.stringify(body));
    };
    if (method === "OPTIONS") { res.statusCode = 204; res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Allow", "GET, OPTIONS"); return res.end(); }
    if (method !== "GET" && method !== "HEAD") {
      return send(402, { ...buildChallenge(tool), note: "Use GET on " + tool.path }, { ...paymentRequiredHeaders(tool), Allow: "GET, OPTIONS" });
    }
    const paid = deps.paid === true || Boolean(req.headers && (req.headers["payment-signature"] || req.headers["x-payment"]));
    if (!paid) return send(402, buildChallenge(tool), paymentRequiredHeaders(tool));
    const q = req.query || {};
    const v = tool.validate(q);
    if (!v.ok) return send(400, { error: v.error, hint: v.hint, charged: false, note: "no payment was taken" });
    let out;
    try { out = await tool.run(v.value, deps); } catch (e) { out = { ok: false, status: 502, error: tool.slug + "_unavailable", details: String(e && e.message || e).slice(0, 160) }; }
    if (!out || !out.ok) {
      return send((out && out.status) || 502, { error: (out && out.error) || tool.slug + "_unavailable", charged: false, note: (out && out.note) || "no payment was taken; please retry", ...(out && out.details ? { details: out.details } : {}) });
    }
    return send(200, out.result);
  };
}
