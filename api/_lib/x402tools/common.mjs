import { assertPublicHttpUrl, PROD_FETCH_SYM } from "../ssrf-guard.mjs";
// Shared helpers for sipiteno x402 tools: JSON fetch with timeout, DNS-over-HTTPS resolver, domain validation.
export const UA = "SipitenoBot/1.0 (+https://sipiteno.com)";
export const UPSTREAM_TIMEOUT_MS = 5000;

export function capFetchTimeout(fetchImpl, ms = UPSTREAM_TIMEOUT_MS) {
  const inner = fetchImpl || fetch;
  const wrapped = (url, init = {}) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    const signal = init.signal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([init.signal, ctl.signal])
      : ctl.signal;
    return Promise.resolve(inner(url, { ...init, signal })).finally(() => clearTimeout(timer));
  };
  if (inner === globalThis.fetch || inner?.[PROD_FETCH_SYM]) wrapped[PROD_FETCH_SYM] = true;
  return wrapped;
}

export async function fetchJson(fetchImpl, url, { timeout = UPSTREAM_TIMEOUT_MS, headers = {}, method = "GET", body, lookup } = {}) {
  const capped = Math.min(Number(timeout) || UPSTREAM_TIMEOUT_MS, UPSTREAM_TIMEOUT_MS);
  let current = await assertPublicHttpUrl(url, lookup);
  let r;
  for (let hop = 0; ; hop++) {
    r = await fetchImpl(current, { method, headers: { "User-Agent": UA, Accept: "application/json", ...headers }, body, signal: AbortSignal.timeout(capped), redirect: "manual" });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location") && hop < 4) {
      current = await assertPublicHttpUrl(new URL(r.headers.get("location"), current).toString(), lookup);
      try { r.body?.cancel(); } catch {}
      continue;
    }
    break;
  }
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json, text, headers: r.headers };
}

export const DOMAIN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export function cleanDomain(raw) {
  let d = String(raw || "").trim().toLowerCase();
  d = d.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
  if (d.startsWith("xn--") === false && /[^\x00-\x7f]/.test(d)) {
    try { d = new URL("http://" + d).hostname; } catch { return null; }
  }
  return DOMAIN_RE.test(d) ? d : null;
}

const TYPES = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, CAA: 257 };
// DNS-over-HTTPS (Cloudflare, Google fallback). Returns { status, answers:[{type,data}], ad } ; status 0 = NOERROR, 3 = NXDOMAIN.
export async function doh(fetchImpl, name, type) {
  const urls = [
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
  ];
  let lastErr;
  for (const u of urls) {
    try {
      const r = await fetchImpl(u, { headers: { Accept: "application/dns-json", "User-Agent": UA }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
      if (!r.ok) { lastErr = new Error("doh_http_" + r.status); continue; }
      const j = await r.json();
      const answers = (j.Answer || []).filter((a) => a.type === TYPES[type]).map((a) => ({ type, data: String(a.data), ttl: a.TTL }));
      return { status: j.Status, answers, ad: Boolean(j.AD) };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("doh_failed");
}
export function txtValue(d) { return String(d).replace(/^"|"$/g, "").replace(/"\s+"/g, ""); }
export function pct(n, d) { return d ? Math.round((n / d) * 10000) / 100 : 0; }
