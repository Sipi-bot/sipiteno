// Shared SSRF-guarded HTML fetch for paid page-audit tools.
// Max 4 MB, default ports only, fail-closed 424/415 with no charge.
import { pinnedFetch, parsePublicUrl } from "./net.mjs";
import { UA } from "./common.mjs";

export const MAX_HTML_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 5_000;

export function validateHttpsUrl(q = {}) {
  const raw = String(q.url || "").trim();
  if (!raw) return { ok: false, error: "missing_url", hint: "url=https://example.com/" };
  const p = parsePublicUrl(raw);
  if (!p.ok) return { ok: false, error: p.error, hint: "url must be a public http(s) URL on default port 80/443" };
  if (p.url.protocol !== "https:" && p.url.protocol !== "http:") {
    return { ok: false, error: "only_http_or_https", hint: "url=https://example.com/" };
  }
  return { ok: true, value: { url: p.url.toString() } };
}

async function readBounded(r, max) {
  const reader = r.body && r.body.getReader ? r.body.getReader() : null;
  if (!reader) {
    const t = await r.text();
    if (t.length > max) return { text: t.slice(0, max), truncated: true, bytes: t.length };
    return { text: t, truncated: false, bytes: t.length };
  }
  const dec = new TextDecoder("utf-8", { fatal: false });
  let out = "", n = 0, truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    out += dec.decode(value, { stream: true });
    if (n >= max) {
      truncated = true;
      try { await reader.cancel(); } catch { /* ignore */ }
      break;
    }
  }
  return { text: out, truncated, bytes: n };
}

function setCookies(headers) {
  if (!headers) return [];
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie() || [];
  const raw = headers.get && headers.get("set-cookie");
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function looksLikeHtml(ctype, text) {
  if (ctype && /^(text\/html|application\/xhtml\+xml)/.test(ctype)) return true;
  if (ctype && !/^text\//.test(ctype) && ctype !== "application/xml") return false;
  const head = String(text || "").slice(0, 400).toLowerCase();
  return /<!doctype html|<html[\s>]|<head[\s>]|<body[\s>]/.test(head);
}

function bareHost(h) {
  return String(h || "").toLowerCase().replace(/\.+$/, "").replace(/^www\./, "");
}

export function sameSiteHost(a, b) {
  return bareHost(a) === bareHost(b);
}

function remainingFor(deps, cap) {
  if (!deps.deadlineAt) return cap;
  return Math.min(cap, deps.deadlineAt - Date.now());
}

// options: deps.sameSiteOnly = true keeps every redirect on the requested host
// or its www counterpart; deps.deadlineAt is an absolute ms deadline.
export async function fetchPublicHtml(url, deps = {}) {
  const lookup = deps.lookup;
  const headers = {
    "User-Agent": UA,
    Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    "Accept-Language": "en",
  };
  let firstCookies = [];
  let g;
  try {
    const parsed = parsePublicUrl(url);
    if (!parsed.ok) throw new Error(parsed.error);
    const startHost = parsed.url.hostname;
    let current = parsed.url;
    let hops = 0;
    const hopDeadline = Date.now() + (deps.timeoutMs || FETCH_TIMEOUT_MS);
    for (;;) {
      const cap = deps.timeoutMs || FETCH_TIMEOUT_MS;
      const budget = remainingFor(deps, Math.min(cap, hopDeadline - Date.now()));
      if (budget <= 0) throw new Error("upstream_timeout");
      const r = await pinnedFetch(current.toString(), {
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(budget),
      }, { fetch: deps.fetch, lookup, dnsTimeoutMs: budget });
      if (hops === 0) firstCookies = setCookies(r.headers);
      const loc = r.headers.get("location");
      if ([301, 302, 303, 307, 308].includes(r.status) && loc) {
        hops += 1;
        if (hops > 3) throw new Error("too_many_redirects");
        const next = new URL(loc, current);
        const np = parsePublicUrl(next.toString());
        if (!np.ok) throw new Error(np.error);
        if (current.protocol === "https:" && np.url.protocol === "http:") throw new Error("https_downgrade_redirect");
        if (deps.sameSiteOnly && !sameSiteHost(np.url.hostname, startHost)) throw new Error("cross_origin_redirect");
        current = np.url;
        continue;
      }
      g = { response: r, finalUrl: current.toString(), hops };
      break;
    }
  } catch (e) {
    const msg = String(e && e.message || "fetch_failed");
    const name = String(e && e.name || "");
    if (msg === "host_not_allowed" || msg === "only_http_or_https" || msg === "invalid_url" || msg === "cross_origin_redirect" || msg === "https_downgrade_redirect") {
      return { ok: false, status: 400, error: msg === "host_not_allowed" ? "host_not_allowed" : msg, note: "the URL is not a public host, so no payment was taken" };
    }
    if (msg === "upstream_timeout" || name === "TimeoutError" || name === "AbortError" || /aborted|timeout/i.test(msg)) {
      return { ok: false, status: 424, error: "upstream_timeout", note: "the page could not be fetched before the deadline, so no payment was taken" };
    }
    return {
      ok: false,
      status: 424,
      error: msg.slice(0, 80),
      note: "the page could not be fetched, so no payment was taken",
    };
  }
  const r = g.response;
  if (r.status >= 400) {
    return { ok: false, status: 424, error: "origin_http_" + r.status, http_status: r.status, note: "the origin returned an error, so no payment was taken" };
  }
  const ctype = String(r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const len = Number(r.headers.get("content-length") || 0);
  if (len > MAX_HTML_BYTES) {
    return { ok: false, status: 424, error: "content_too_large", note: "page exceeds 4 MB, so no payment was taken" };
  }
  const body = await readBounded(r, MAX_HTML_BYTES);
  if (body.truncated || body.bytes > MAX_HTML_BYTES) {
    return { ok: false, status: 424, error: "content_too_large", note: "page exceeds 4 MB, so no payment was taken" };
  }
  if (!looksLikeHtml(ctype, body.text)) {
    return {
      ok: false,
      status: 415,
      error: "not_html",
      content_type: ctype || null,
      note: "the URL did not return HTML, so no payment was taken",
    };
  }
  return {
    ok: true,
    url,
    final_url: g.finalUrl,
    http_status: r.status,
    content_type: ctype || "text/html",
    html: body.text,
    bytes: body.bytes,
    set_cookie: firstCookies,
    headers: r.headers,
  };
}

export function snippet(html, index, radius = 80) {
  const s = String(html || "");
  const i = Math.max(0, index);
  return s.slice(Math.max(0, i - 20), Math.min(s.length, i + radius)).replace(/\s+/g, " ").trim().slice(0, 160);
}
