// Read-only agent friction checks for the free store checker.
import dns from "node:dns";
import { assertPublicHttpUrl } from "./ssrf-guard.mjs";

export const AGENT_FRICTION_UA = "SipitenoAgentFriction/1.0 (+https://sipiteno.com/free/ai-agent-store-checker)";
const OVERALL_DEADLINE_MS = 12000;
const PER_FETCH_MS = 5000;
const MAX_REQUESTS = 12;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

const RATE_WINDOW_MS = 60 * 1000;
const RATE_CAP = 10;
const RATE_MAX_IPS = 5000;
const RATE_HITS = new Map();

function deny(res) {
  res.setHeader("Retry-After", "60");
  res.status(429).json({ error: "agent_friction_rate_limited", retry_after_s: 60 });
  return false;
}

export function agentFrictionRateLimit(req, res) {
  const h = req.headers || {};
  const ip = String(h["x-vercel-forwarded-for"] || h["x-forwarded-for"] || h["x-real-ip"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  if (RATE_HITS.size >= RATE_MAX_IPS && !RATE_HITS.has(ip)) {
    for (const [k, v] of RATE_HITS) {
      if (!v.length || now - v[v.length - 1] >= RATE_WINDOW_MS) RATE_HITS.delete(k);
    }
    if (RATE_HITS.size >= RATE_MAX_IPS) return deny(res);
  }
  const arr = (RATE_HITS.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  res.setHeader("X-RateLimit-Limit", String(RATE_CAP));
  if (arr.length >= RATE_CAP) {
    res.setHeader("X-RateLimit-Remaining", "0");
    return deny(res);
  }
  arr.push(now);
  RATE_HITS.set(ip, arr);
  res.setHeader("X-RateLimit-Remaining", String(RATE_CAP - arr.length));
  return true;
}

export function _resetAgentFrictionRateLimit() { RATE_HITS.clear(); }

function decoded(value) {
  let s = String(value);
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(s);
      if (next === s) break;
      s = next;
    } catch { return null; }
  }
  return s.toLowerCase();
}

// Never request endpoints that can change a cart, start checkout, or place an order.
function forbiddenUrl(u) {
  const raw = decoded(u.pathname + "?" + u.search);
  if (raw === null) return true;
  const s = raw.replace(/[;\\]+/g, "/");
  if (/(checkout|check-out|cart\/(add|change|update|clear|remove|delete)|add[-_ ]?to[-_ ]?cart|remove_item|remove[-_]cart|\/orders?(\/|\?|$)|order-pay|order-received|buy[-_]now)/i.test(s)) return true;
  for (const [key, val] of u.searchParams) {
    const k = key.toLowerCase();
    if (["add", "quantity", "id", "action"].includes(k) && /cart/i.test(u.pathname)) return true;
    if (k === "wc-ajax" && val !== "get_refreshed_fragments") return true;
  }
  if (/\/wp-json\/wc\/store(?:\/v1)?\/cart(?:\/|$)/i.test(u.pathname)) {
    return !/\/wp-json\/wc\/store(?:\/v1)?\/cart\/?$/i.test(u.pathname);
  }
  return false;
}

function stripWww(host) { return String(host || "").toLowerCase().replace(/^www\./, ""); }
export function sameStoreHost(a, b) {
  const x = stripWww(a), y = stripWww(b);
  return Boolean(x) && x === y;
}

function isLoginUrl(u) {
  return /(^|\/)(login|log-in|signin|sign-in|wp-login\.php|account\/login)(\/|\.php|$)/i.test(u.pathname);
}

export function safeSameStoreUrl(raw, base, storeHost) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const u = new URL(decodeEntities(raw.trim()), base);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password || u.port) return null;
    if (!sameStoreHost(u.hostname, storeHost)) return null;
    if (u.toString().length > 2000 || forbiddenUrl(u)) return null;
    u.hash = "";
    return u.toString();
  } catch { return null; }
}

export function normalizeInput(input = {}) {
  const fail = (error) => ({ error, status: 400 });
  if (!input || typeof input.domain !== "string" || !input.domain.trim() || input.domain.length > 500) {
    return fail("Enter a store domain, e.g. yourstore.com.");
  }
  let raw = input.domain.trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = "https://" + raw;
  let d;
  try { d = new URL(raw); } catch { return fail("Enter a valid store domain."); }
  const host = d.hostname.toLowerCase();
  if (!["http:", "https:"].includes(d.protocol) || d.username || d.password || d.port ||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(host) || host.includes("..") ||
      /(^|\.)(localhost|local|internal)$/.test(host)) {
    return fail("Enter a public store domain, e.g. yourstore.com.");
  }
  let start = "https://" + host + "/";
  if (d.pathname !== "/" || d.search) start = safeSameStoreUrl("https://" + host + d.pathname + d.search, null, host);
  if (input.url !== undefined && input.url !== "") {
    if (typeof input.url !== "string" || !/^https?:\/\//i.test(input.url)) return fail("url must be an HTTP or HTTPS page on the same store.");
    start = safeSameStoreUrl(input.url, null, host);
  }
  if (!start) return fail("Use a public page on the same store. Cart changes, checkout and orders are not checked.");
  return { domain: host, start };
}

function timeoutError() {
  const e = new Error("timeout");
  e.name = "TimeoutError";
  return e;
}

function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(timeoutError());
    if (signal.aborted) {
      Promise.resolve(promise).catch(() => {});
      reject(timeoutError());
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve(promise).then(
      (v) => { signal.removeEventListener("abort", onAbort); resolve(v); },
      (e) => { signal.removeEventListener("abort", onAbort); reject(e); }
    );
  });
}

function cancel(res) {
  try { Promise.resolve(res?.body?.cancel()).catch(() => {}); } catch {}
}

async function fetchPage(url, ctx, method = "GET") {
  const failed = (reason, extra = {}) => ({ ok: false, reason, status: 0, text: "", headers: null, url, ...extra });
  if (method !== "GET" && method !== "HEAD") return failed("method");
  const remaining = ctx.deadline - Date.now();
  if (remaining <= 0) return failed("timeout");
  const perFetch = Math.min(ctx.perFetchMs, remaining);
  const controller = new AbortController();
  const abortAll = () => controller.abort();
  ctx.controller.signal.addEventListener("abort", abortAll, { once: true });
  const timer = setTimeout(() => controller.abort(), perFetch);
  const signal = controller.signal;
  let current = String(url);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const safe = safeSameStoreUrl(current, undefined, ctx.host);
      if (!safe) return failed("blocked_url");
      if (ctx.requests >= MAX_REQUESTS) return failed("limit");
      const clean = await abortable(assertPublicHttpUrl(safe, ctx.lookup), signal);
      if (signal.aborted) throw timeoutError();
      if (ctx.requests >= MAX_REQUESTS) return failed("limit");
      ctx.requests++;
      const res = await abortable(ctx.fetch(clean, {
        method,
        redirect: "manual",
        credentials: "omit",
        cache: "no-store",
        signal,
        headers: { "User-Agent": AGENT_FRICTION_UA, Accept: "text/html,application/json;q=0.9,*/*;q=0.8" },
      }), signal);

      if ([301, 302, 303, 307, 308].includes(res.status)) {
        cancel(res);
        const loc = res.headers.get("location");
        if (!loc) return failed("redirect");
        const next = new URL(loc, clean);
        if (isLoginUrl(next)) return failed("login", { status: res.status });
        if (!sameStoreHost(next.hostname, ctx.host)) return failed("other_host");
        current = next.toString();
        continue;
      }

      let text = "";
      let truncated = false;
      if (method !== "HEAD" && res.body) {
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        try {
          while (true) {
            const { done, value } = await abortable(reader.read(), signal);
            if (done) break;
            const chunk = Buffer.from(value);
            if (total + chunk.length > MAX_BYTES) {
              chunks.push(chunk.subarray(0, MAX_BYTES - total));
              truncated = true;
              break;
            }
            chunks.push(chunk);
            total += chunk.length;
          }
        } finally {
          try { Promise.resolve(reader.cancel()).catch(() => {}); } catch {}
        }
        text = Buffer.concat(chunks).toString("utf8");
      }
      return { ok: true, status: res.status, text, truncated: truncated || res.status === 206, headers: res.headers, url: clean };
    }
    return failed("redirect");
  } catch (e) {
    if (signal.aborted || e?.name === "TimeoutError" || e?.name === "AbortError") return failed("timeout");
    const code = String(e?.code || e?.message || "");
    if (["host_not_allowed", "blocked_url_scheme", "blocked_url_port", "blocked_url_credentials", "invalid_url"].includes(code)) return failed("blocked_url");
    return failed("network");
  } finally {
    clearTimeout(timer);
    ctx.controller.signal.removeEventListener("abort", abortAll);
  }
}

function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp|euro|pound|dollar);/gi, (all, e) => {
    const k = e.toLowerCase();
    const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", euro: "€", pound: "£", dollar: "$" };
    if (k in named) return named[k];
    const n = k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
}

function withoutCode(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|template|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
}

function visibleText(html) {
  return decodeEntities(withoutCode(html).replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function attributes(tag) {
  const out = {};
  const re = /([^\s=<>/"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g;
  let m;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}

function tags(html, names = "[a-z][a-z0-9-]*") {
  const re = new RegExp("<(" + names + ")\\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*>", "gi");
  const out = [];
  let m;
  while ((m = re.exec(html))) out.push({ name: m[1].toLowerCase(), attrs: attributes(m[0]), index: m.index, length: m[0].length });
  return out;
}

export function detectBotWall(r) {
  if (!r || !r.ok) return false;
  if (r.status === 403) return true;
  const cf = r.headers?.get("cf-mitigated");
  if (cf && /challenge|block|captcha/i.test(cf)) return true;
  // Server errors and timeouts are failed fetches, unless an explicit challenge header says otherwise.
  // 503 and 429 are also used to serve actual bot challenges.
  if (r.status >= 500 && r.status !== 503) return false;
  if (r.status === 408) return false;
  const text = r.text || "";
  const title = decodeEntities((text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").replace(/\s+/g, " ").trim();
  if (/^(just a moment|attention required|access denied|security check|security verification|robot check|are you a robot|verify you are human|pardon our interruption|request rejected)/i.test(title)) return true;
  if (/id\s*=\s*["'](?:challenge-form|challenge-running|cf-challenge-running|px-captcha|captcha-form)["']/i.test(text)) return true;
  const visible = visibleText(text);
  if (visible.length < 5000 && /\b(verify (that )?you are (a )?human|verify you(?:'|’)re human|checking your browser|complete the (security )?captcha|please solve the captcha|press and hold to confirm)\b/i.test(visible)) return true;
  if ([401, 429, 503].includes(r.status) && /captcha|cf-chl-|cf_chl_|challenge-platform/i.test(text)) return true;
  return false;
}

function isParked(html) {
  const title = decodeEntities((String(html).match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const visible = visibleText(html);
  const text = title + " " + visible;
  if (visible.length > 5000) return false;
  const localized = text.replace(/&(aacute|eacute|iacute|oacute|uacute|egrave|auml|ouml|uuml|szlig);/gi, (_, e) => ({
    aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", egrave: "è", auml: "ä", ouml: "ö", uuml: "ü", szlig: "ß"
  })[e.toLowerCase()] || _);
  if (/(?:(?:este|el)\s+(?:dominio|sitio\s+web)|dominio)\s+(?:(?:est[aá]|se\s+encuentra)\s+)?(?:actualmente\s+)?(?:en\s+venta|aparcado|estacionado)|compra\s+este\s+dominio|(?:esta|este)\s+(?:p[aá]gina|sitio)\s+est[aá]\s+en\s+mantenimiento/i.test(localized)) return true;
  if (/(?:(?:dit|deze)\s+(?:domein(?:naam)?|website)|domein(?:naam)?)\s+(?:(?:is|staat|wordt)\s+)?(?:momenteel\s+)?(?:te\s+koop|geparkeerd)|koop\s+(?:dit|deze)\s+domein(?:naam)?|(?:deze\s+)?website\s+(?:is|staat)\s+(?:tijdelijk\s+)?(?:in|onder)\s+onderhoud/i.test(localized)) return true;
  if (/(?:diese|die)\s+(?:domain|webseite|website)\s+(?:(?:steht|ist|wird)\s+)?(?:derzeit\s+)?(?:zum\s+verkauf|zu\s+verkaufen|verka[uü]uflich|geparkt|parkend)|(?:kaufen\s+sie\s+diese\s+domain|diese\s+domain\s+kaufen)|(?:diese\s+)?(?:webseite|website)\s+(?:wird\s+(?:gerade\s+)?gewartet|befindet\s+sich\s+in\s+wartung)/i.test(localized)) return true;
  if (/(?:(?:questo|il)\s+(?:dominio|sito(?:\s+web)?)|dominio)\s+(?:(?:[eè]|si\s+trova)\s+)?(?:attualmente\s+)?(?:in\s+vendita|parcheggiato)|acquista\s+questo\s+dominio|(?:questo\s+)?sito(?:\s+web)?\s+(?:[eè]\s+)?(?:temporaneamente\s+)?in\s+manutenzione/i.test(localized)) return true;
  return /\b(?:(?:this|the)\s+(?:domain|website|web\s*site)(?:\s+name)?\s+(?:is|may\s+be)\s+(?:currently\s+)?(?:parked|for\s+sale)|domain\s+(?:name\s+)?(?:is\s+)?(?:parked|for\s+sale)|parked\s+(?:domain|free)|buy\s+this\s+domain|(?:domain|website)\s+is\s+available\s+for\s+purchase|get\s+this\s+domain|[a-z0-9-]+(?:\.[a-z0-9-]+)+\s+is\s+(?:parked|for\s+sale))\b/i.test(text);
}

function readable(r) {
  if (!r || !r.ok || r.status < 200 || r.status >= 300 || detectBotWall(r)) return false;
  try { if (isLoginUrl(new URL(r.url))) return false; } catch { return false; }
  if (!r.text.trim() || isParked(r.text)) return false;
  const title = decodeEntities((r.text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").trim();
  if (/^(?:log\s?in|sign\s?in|login)(?:\s*[-–—|:].*)?$/i.test(title)) return false;
  const ct = r.headers?.get("content-type") || "";
  return !ct || /text\/html|application\/xhtml\+xml/i.test(ct);
}

function jsonLd(html, mainOnly = false) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  const walk = (o, depth = 0) => {
    if (!o || typeof o !== "object" || depth > 20 || out.length > 5000) return;
    if (mainOnly && !Array.isArray(o) && types(o).some((t) => ["itemlist", "listitem", "review", "userreview", "criticreview"].includes(t))) return;
    out.push(...(Array.isArray(o) ? [] : [o]));
    for (const [k, v] of Object.entries(o)) {
      if (mainOnly && ["review", "reviews", "isRelatedTo", "isSimilarTo", "isAccessoryOrSparePartFor", "itemListElement"].includes(k)) continue;
      if (v && typeof v === "object") walk(v, depth + 1);
    }
  };
  while ((m = re.exec(html || ""))) {
    if (!/^application\/ld\+json(?:\s*;|$)/i.test(attributes(" " + m[1]).type || "")) continue;
    try { walk(JSON.parse(m[2].trim())); } catch { /* ignore malformed structured data */ }
  }
  return out;
}

function types(o) {
  const t = o?.["@type"];
  return (Array.isArray(t) ? t : [t]).map((x) => String(x || "").replace(/^https?:\/\/schema\.org\//i, "").toLowerCase());
}

function products(objects) {
  return objects.filter((o) => types(o).some((t) => ["product", "productgroup", "productmodel", "individualproduct", "someproducts"].includes(t)));
}

function offers(product) {
  const out = [];
  const visit = (o, depth = 0) => {
    if (!o || typeof o !== "object" || depth > 5) return;
    if (Array.isArray(o)) { o.forEach((x) => visit(x, depth + 1)); return; }
    out.push(o);
    if (o.offers) visit(o.offers, depth + 1);
    if (o.priceSpecification) visit(o.priceSpecification, depth + 1);
  };
  visit(product.offers);
  return out;
}

function numericPrice(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0;
  return typeof v === "string" && /^\s*\d+(?:[.,]\d+)*\s*$/.test(v);
}

const CURRENCY_RE = /(?:(?:[$€£¥]|USD|EUR|GBP|UAH|PLN)\s?\d+(?:[.,]\d+)*)|(?:\d+(?:[.,]\d+)*\s?(?:[$€£¥₴]|USD|EUR|GBP|UAH|PLN|zł))/i;
const STOCK_VALUES = /^(?:https?:\/\/(?:www\.)?schema\.org\/)?(InStock|OutOfStock|PreOrder|PreSale|SoldOut|Discontinued|BackOrder|InStoreOnly|LimitedAvailability|OnlineOnly|Reserved)$/i;
function validStock(v) { return typeof v === "string" && STOCK_VALUES.test(v.trim()); }

function elementContent(html, tag) {
  const start = tag.index + tag.length;
  const rest = html.slice(start, start + 2500);
  const end = rest.toLowerCase().indexOf("</" + tag.name);
  return end >= 0 ? rest.slice(0, end) : rest.slice(0, 500);
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

function isSecondaryElement(name, a) {
  if (["html", "body", "main", "head"].includes(name)) return false;
  const props = String(a.itemprop || "").toLowerCase().split(/\s+/);
  if (props.some((p) => ["review", "reviews", "isrelatedto", "issimilarto"].includes(p))) return true;
  const itemtype = String(a.itemtype || "").toLowerCase();
  if (/schema\.org\/(?:review|userreview|itemlist)\b/.test(itemtype)) return true;
  const label = [a.class || "", a.id || "", a["data-section-type"] || "", a["data-testid"] || ""].join(" ")
    .replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
  return label.split(/[^a-z0-9]+/).some((w) => /^(related|recommendations?|recommended|recommend|upsells?|crosssells?|review|reviews|testimonials?|comments?)$/.test(w))
    || /\b(?:up-sells?|cross-sells?|you-may-also-like|also-like|recently-viewed)\b/.test(label.replace(/[\s_]+/g, "-"));
}

// Remove nested sections describing other products or customer reviews.
function mainProductHtml(html) {
  const clean = withoutCode(html);
  const re = /<(\/)?([a-z][a-z0-9-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  let out = "";
  let copied = 0;
  let skipping = null;
  let depth = 0;
  let m;
  while ((m = re.exec(clean))) {
    const closing = Boolean(m[1]);
    const name = m[2].toLowerCase();
    if (skipping) {
      if (name === skipping) {
        if (closing) depth--;
        else if (!/\/\s*>$/.test(m[0])) depth++;
        if (depth === 0) {
          copied = re.lastIndex;
          skipping = null;
        }
      }
      continue;
    }
    if (closing || VOID_TAGS.has(name)) continue;
    if (isSecondaryElement(name, attributes(m[0]))) {
      out += clean.slice(copied, m.index) + " ";
      if (/\/\s*>$/.test(m[0])) {
        copied = re.lastIndex;
      } else {
        skipping = name;
        depth = 1;
      }
    }
  }
  if (!skipping) out += clean.slice(copied);
  return out;
}

export function hasPrice(html) {
  const ps = products(jsonLd(html, true));
  for (const p of ps) for (const o of offers(p)) {
    if (numericPrice(o.price) || numericPrice(o.lowPrice) || numericPrice(o.highPrice)) return true;
  }
  const clean = mainProductHtml(html);
  for (const t of tags(clean)) {
    const a = t.attrs;
    const prop = (a.property || a.name || "").toLowerCase();
    if (["product:price:amount", "og:price:amount"].includes(prop) && numericPrice(a.content)) return true;
    if ((a.itemprop || "").split(/\s+/).some((x) => x === "price" || x === "lowPrice")) {
      if (numericPrice(a.content)) return true;
      const content = decodeEntities(elementContent(clean, t).replace(/<[^>]+>/g, " "));
      if (numericPrice(content) || CURRENCY_RE.test(content)) return true;
    }
    if (/\b(price|product-price|product__price|woocommerce-Price-amount|amount|price-item)\b/i.test(a.class || "")) {
      const content = decodeEntities(elementContent(clean, t).replace(/<[^>]+>/g, " "));
      // Avoid treating a shipping threshold as a product price.
      if (CURRENCY_RE.test(content) && !/\b(shipping|delivery)\b/i.test(content)) return true;
    }
  }
  return false;
}

export function hasAvailability(html) {
  for (const p of products(jsonLd(html, true))) {
    if (validStock(p.availability)) return true;
    if (offers(p).some((o) => validStock(o.availability))) return true;
  }
  const clean = mainProductHtml(html);
  for (const t of tags(clean)) {
    const a = t.attrs;
    if ((a.itemprop || "").split(/\s+/).includes("availability")) {
      const v = a.href || a.content || elementContent(clean, t).replace(/<[^>]+>/g, "").trim();
      if (validStock(v)) return true;
    }
    const prop = (a.property || a.name || "").toLowerCase();
    if (["product:availability", "og:availability"].includes(prop) && /^(in stock|instock|out of stock|oos|outofstock|preorder|available for order|pending|discontinued)$/i.test(a.content || "")) return true;
    const classes = (a.class || "").toLowerCase().split(/\s+/);
    if (classes.includes("stock") && (classes.includes("in-stock") || classes.includes("out-of-stock") || classes.includes("available-on-backorder"))) return true;
  }
  return /\b(in stock|out of stock|sold out|backordered|back-order|available for pre-?order|only \d+ left|\d+ (?:items? )?(?:in stock|left in stock)|в наявності|немає в наявності|auf lager|en stock|en rupture de stock)\b/i.test(visibleText(clean));
}

function collectLinks(html, baseUrl, host) {
  const out = [];
  const clean = withoutCode(html);
  const re = /<a\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/a\s*>/gi;
  let m;
  while ((m = re.exec(clean))) {
    const open = m[0].slice(0, m[0].indexOf(">") + 1);
    const a = attributes(open);
    if (!a.href || /^(#|mailto:|tel:|javascript:|data:)/i.test(a.href.trim())) continue;
    const url = safeSameStoreUrl(a.href, baseUrl, host);
    if (!url) continue;
    const label = decodeEntities(m[1].slice(0, 2000).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    out.push({ url, label });
  }
  return out;
}

function isProductUrl(url) {
  try { return /\/(?:products?|product-item|shop|item)\/[^/]+/i.test(new URL(url).pathname); } catch { return false; }
}

function shippingLinks(pages, host) {
  const out = [];
  for (const p of pages) {
    for (const l of collectLinks(p.text, p.url, host)) {
      let path = new URL(l.url).pathname;
      try { path = decodeURIComponent(path); } catch {}
      if (/shipping|delivery|shipping-policy|versand|livraison|spedizion|consegna|consegne|доставка|env[ií]os?|entregas?|verzend|bezorg|levering|lieferung|lieferbedingungen|lieferzeit/i.test(l.label.normalize("NFC")) ||
          /(^|\/)(?:[^/]*[-_])?(shipping|delivery|versand|livraison|spedizioni|spedizione|consegna|consegne|env[ií]os?|entregas?|verzending|verzendkosten|verzendinformatie|bezorging|levering|lieferung|lieferbedingungen|lieferzeiten)(?:[-_][^/]*)?(?:\/|$)/i.test(path.normalize("NFC"))) {
        if (!isProductUrl(l.url) && !out.some((x) => x.url === l.url)) out.push(l);
      }
    }
  }
  return out;
}

const SHIPPING_INFO = /\b(?:free\s+(?:(?:standard|express|international|worldwide|u\.s\.|us|uk|domestic)\s+)?(?:shipping|delivery)|(?:shipping|delivery)\s+(?:is\s+free|takes?\b|within\b|in\s+\d|costs?\s+[$€£\d]|from\s+[$€£\d]|(?:times?|rates?)\s*[:–-])|(?:we\s+)?(?:ship|deliver)\s+(?:worldwide|internationally|across|to\s+|within\b|in\s+\d)|(?:shipping|delivery)\s+on\s+(?:all\s+)?orders)/i;

function structuredShipping(html) {
  return jsonLd(html).some((o) => {
    const s = o.shippingDetails;
    if (!s) return false;
    return (Array.isArray(s) ? s : [s]).some((x) => x && typeof x === "object" && Object.keys(x).some((k) => !k.startsWith("@")));
  });
}

function directShipping(html) {
  if (structuredShipping(html)) return true;
  // Link labels alone don't establish that the linked policy can be read.
  const clean = withoutCode(html).replace(/<a\b[^>]*>[\s\S]*?<\/a\s*>/gi, " ");
  return SHIPPING_INFO.test(visibleText(clean));
}

function parseJson(r) {
  if (!r?.ok || r.truncated) return null;
  try { return JSON.parse(r.text); } catch { return null; }
}

function detectPlatform(pages) {
  const html = pages.map((p) => p.text).join("\n");
  if (/cdn\.shopify\.com|Shopify\.theme|Shopify\.shop|\.myshopify\.com/i.test(html) ||
      pages.some((p) => p.headers?.get("x-shopid") || /shopify/i.test(p.headers?.get("powered-by") || ""))) return "shopify";
  if (/woocommerce|wp-content\/plugins\/woocommerce/i.test(html)) return "woocommerce";
  return "other";
}

function loginPage(r) {
  if (r?.reason === "login" || r?.status === 401) return true;
  if (!r?.ok || r.status < 200 || r.status >= 300) return false;
  const title = (r.text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "";
  return /^(log\s?in|sign\s?in|login)\b/i.test(title.trim());
}

async function checkCart(ctx, pages, platform) {
  const origin = new URL(pages[0].url).origin;
  const classify = (r) => {
    if (loginPage(r)) return "fail";
    if (!r.ok || detectBotWall(r)) return "unknown";
    if (r.status === 404 || r.status === 410) return "fail";
    return "unknown";
  };
  if (platform === "shopify") {
    const r = await fetchPage(origin + "/cart.js", ctx);
    ctx.cartResponses.push(r);
    if (r.ok && r.status === 200 && !detectBotWall(r)) {
      const j = parseJson(r);
      if (j && Array.isArray(j.items) && typeof j.item_count === "number") return "pass";
      return loginPage(r) ? "fail" : "unknown";
    }
    return classify(r);
  }
  if (platform === "woocommerce") {
    // WooCommerce may be installed in a subdirectory; use links to locate its REST API.
    let rest = origin + "/wp-json/wc/store/v1/cart";
    for (const p of pages) {
      const api = tags(withoutCode(p.text), "link").find((t) => /https:\/\/api\.w\.org\/?/.test(t.attrs.rel || ""));
      if (api) {
        const u = safeSameStoreUrl(api.attrs.href || "", p.url, ctx.host);
        if (u) {
          const parsed = new URL(u);
          if (/\/wp-json\/?$/.test(parsed.pathname)) rest = parsed.origin + parsed.pathname.replace(/\/?$/, "/") + "wc/store/v1/cart";
          else if (parsed.searchParams.get("rest_route") === "/") {
            parsed.searchParams.set("rest_route", "/wc/store/v1/cart");
            rest = parsed.toString();
          }
          break;
        }
      }
    }
    const r = await fetchPage(rest, ctx);
    ctx.cartResponses.push(r);
    if (r.ok && r.status === 200 && !detectBotWall(r)) {
      const j = parseJson(r);
      if (j && Array.isArray(j.items) && j.totals && typeof j.totals === "object") return "pass";
      if (loginPage(r)) return "fail";
    }
    if (loginPage(r)) return "fail";
    if (!r.ok || detectBotWall(r) || r.status === 429 || r.status >= 500) return "unknown";
    const f = await fetchPage(origin + "/?wc-ajax=get_refreshed_fragments", ctx);
    ctx.cartResponses.push(f);
    const j = parseJson(f);
    if (f.ok && f.status === 200 && !detectBotWall(f) && j && j.fragments && typeof j.fragments === "object" && !Array.isArray(j.fragments)) return "pass";
    const verdict = classify(f);
    const firstMissing = r.ok && [404, 410].includes(r.status);
    // An unreadable first response cannot be disproved by a missing fallback endpoint.
    if (verdict === "fail" && !firstMissing && !loginPage(f)) return "unknown";
    return verdict;
  }

  const links = pages.flatMap((p) => collectLinks(p.text, p.url, ctx.host));
  const cart = links.find((l) => {
    const u = new URL(l.url);
    return /\/(?:cart|basket|bag|warenkorb)\/?$/i.test(u.pathname) && !u.search;
  });
  if (!cart) return "unknown";
  const r = await fetchPage(cart.url, ctx);
  ctx.cartResponses.push(r);
  if (loginPage(r)) return "fail";
  if (readable(r)) {
    return /\b(cart|basket|bag|warenkorb)\b/i.test(visibleText(r.text)) ? "pass" : "unknown";
  }
  return classify(r);
}

async function checkShipping(ctx, pages) {
  if (!pages.length) return "unknown";
  if (pages.some((p) => directShipping(p.text))) return "pass";
  const links = shippingLinks(pages, ctx.host);
  const link = links[0];
  if (link) {
    const r = await fetchPage(link.url, ctx);
    ctx.shippingResponse = r;
    if (readable(r)) {
      if (structuredShipping(r.text)) return "pass";
      const text = visibleText(r.text);
      // Require more than a navigation label repeating the word "shipping".
      const content = visibleText(withoutCode(r.text).replace(/<(nav|header|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " "));
      const policyText = content.replace(/&(aacute|iacute|oacute);/gi, (_, e) => ({ aacute: "á", iacute: "í", oacute: "ó" })[e.toLowerCase()]).normalize("NFC");
      if (/(?<![\p{L}\p{N}_])(shipping|delivery|deliver|ship|dispatch|versand|versandkosten|lieferung|lieferzeit|lieferzeiten|livraison|spedizioni|spedizione|spediamo|consegna|consegne|доставка|env[ií]o|env[ií]os|entrega|entregas|verzending|verzendkosten|verzenden|bezorging|levering)(?![\p{L}\p{N}_])/iu.test(policyText) && content.length >= 20) return "pass";
      if (SHIPPING_INFO.test(text)) return "pass";
      return r.truncated ? "unknown" : "fail";
    }
    if (r.ok && [404, 410, 401].includes(r.status)) return "fail";
    if (r.reason === "login") return "fail";
    return "unknown";
  }
  return pages.some((p) => p.truncated) ? "unknown" : "fail";
}

const LABELS = {
  price: "Price",
  availability: "Availability",
  shipping: "Shipping",
  cart: "Cart path",
  botwall: "Bot wall",
};

const FIX = {
  price: {
    pass: "The price can be read without running JavaScript; keep it consistent with the product price.",
    fail: "Add the product price to the server-rendered page and to Product JSON-LD offers.",
    unknown: "We could not read a product page; try again or check a public product URL.",
  },
  availability: {
    pass: "Stock status is stated in the page; keep it updated when inventory changes.",
    fail: "Show stock status on the product page and add availability to Product JSON-LD offers.",
    unknown: "We could not read a product page; try again or check a public product URL.",
  },
  shipping: {
    pass: "Shipping information was found; keep delivery costs and times up to date.",
    fail: "Publish shipping costs and delivery times and link to that policy from your store pages.",
    unknown: "We could not verify shipping information; try again and make sure the shipping policy is publicly readable.",
  },
  cart: {
    pass: "The cart can be read without signing in; this check did not add items or start checkout.",
    fail: "Make the public cart page or cart endpoint readable without signing in.",
    unknown: "We could not verify the cart path; check that your cart is publicly reachable without signing in.",
  },
  botwall: {
    pass: "The pages we requested answered a plain automated request without a visible challenge.",
    fail: "Agents are blocked by a 403 response or a bot challenge; review your firewall rules for shopping agents.",
    unknown: "We could not reach the store reliably; try again later to check whether agents are blocked.",
  },
};

function result(domain, statuses, platform) {
  const checks = {};
  for (const k of Object.keys(LABELS)) {
    const status = statuses[k] || "unknown";
    checks[k] = { label: LABELS[k], status, fix: FIX[k][status] };
  }
  return platform ? { domain, platform, checks } : { domain, checks };
}

export async function runAgentFriction(input, deps = {}) {
  const normalized = normalizeInput(input);
  if (normalized.error) return normalized;
  const { domain, start } = normalized;
  const overallMs = deps.overallMs || OVERALL_DEADLINE_MS;
  const ctx = {
    host: domain,
    deadline: Date.now() + overallMs,
    perFetchMs: deps.perFetchMs || PER_FETCH_MS,
    controller: new AbortController(),
    requests: 0,
    fetch: deps.fetch || globalThis.fetch,
    lookup: deps.lookup || dns.promises.lookup,
    cartResponses: [],
    shippingResponse: null,
  };
  const statuses = {};
  let timer;

  async function run() {
    const home = await fetchPage(start, ctx);
    if (!home.ok && home.reason === "blocked_url" && ctx.requests === 0) {
      return { error: "This address cannot be checked. Enter a public store domain.", status: 400 };
    }
    if (detectBotWall(home)) {
      statuses.botwall = "fail";
      // Stop after a block; do not try other pages or user agents.
      return result(domain, statuses);
    }
    if (!readable(home)) return result(domain, statuses);
    ctx.platform = detectPlatform([home]);

    let product = isProductUrl(home.url) || products(jsonLd(home.text)).some(() => isProductUrl(home.url)) ? home : null;
    const pages = [home];
    let productResponse = null;

    if (!product) {
      const candidates = collectLinks(home.text, home.url, domain)
        .filter((l) => isProductUrl(l.url))
        .map((l) => {
          const u = new URL(l.url);
          u.search = "";
          return u.toString();
        });
      const chosen = candidates.find((u) => !/gift[-_ ]?card/i.test(u)) || candidates[0];
      if (chosen) {
        productResponse = await fetchPage(chosen, ctx);
        if (readable(productResponse)) {
          product = productResponse;
          pages.unshift(productResponse);
        }
      }
    }

    // Some store homepages use custom product URLs or list no products.
    // Read one public catalog entry only to discover a product page.
    if (!product && !productResponse) {
      const homePlatform = detectPlatform([home]);
      const origin = new URL(home.url).origin;
      let catalog = null;
      if (homePlatform === "woocommerce") catalog = origin + "/wp-json/wc/store/v1/products?per_page=5";
      else if (homePlatform === "shopify") catalog = origin + "/products.json?limit=5";
      if (catalog) {
        const c = await fetchPage(catalog, ctx);
        ctx.discoveryResponse = c;
        const data = c.ok && c.status >= 200 && c.status < 300 && !detectBotWall(c) ? parseJson(c) : null;
        ctx.discoveryFailed = !(data && (Array.isArray(data) || Array.isArray(data.products)));
        const entries = Array.isArray(data) ? data : Array.isArray(data?.products) ? data.products : [];
        const urls = entries.map((p) => {
          if (!p || typeof p !== "object") return null;
          if (homePlatform === "woocommerce") return typeof p.permalink === "string" ? safeSameStoreUrl(p.permalink, origin, domain) : null;
          return typeof p.handle === "string" && p.handle ? safeSameStoreUrl(origin + "/products/" + encodeURIComponent(p.handle), origin, domain) : null;
        }).filter(Boolean);
        const chosen = urls.find((u) => !/gift[-_ ]?card/i.test(u)) || urls[0];
        if (entries.length && !chosen) ctx.discoveryFailed = true;
        if (chosen) {
          productResponse = await fetchPage(chosen, ctx);
          if (readable(productResponse)) {
            product = productResponse;
            pages.unshift(productResponse);
          }
        }
      }
    }

    const platform = detectPlatform(pages);
    ctx.platform = platform;
    const discoveryFailed = Boolean(ctx.discoveryResponse && !product && (ctx.discoveryFailed || !ctx.discoveryResponse.ok || ctx.discoveryResponse.status < 200 || ctx.discoveryResponse.status >= 300 || detectBotWall(ctx.discoveryResponse)));
    const productMissing = (!product && Boolean(productResponse)) || discoveryFailed;
    const productPages = product ? [product] : [];
    if (!product && products(jsonLd(home.text, true)).length) productPages.push(home);

    for (const [key, fn] of [["price", hasPrice], ["availability", hasAvailability]]) {
      if (productMissing) statuses[key] = "unknown";
      else if (productPages.some((p) => fn(p.text))) statuses[key] = "pass";
      else if (productPages.length && !productPages.some((p) => p.truncated)) statuses[key] = "fail";
      else statuses[key] = "unknown";
    }

    await Promise.all([
      checkShipping(ctx, pages).then((v) => {
        const foreign = [...pages, ctx.shippingResponse].filter(Boolean).some((p) => {
          const tag = (String(p.text || "").match(/<html\b[^>]*>/i) || [])[0];
          return tag && /^(es|nl|de|it)(?:[-_]|$)/i.test(attributes(tag).lang || "");
        });
        statuses.shipping = v === "fail" && (productMissing || foreign) ? "unknown" : v;
      }),
      checkCart(ctx, pages, platform).then((v) => {
        // The unread product page may identify a different platform and cart endpoint.
        statuses.cart = v === "fail" && productMissing && platform === "other" ? "unknown" : v;
      }),
    ]);

    const responses = [home, ctx.discoveryResponse, productResponse, ctx.shippingResponse, ...ctx.cartResponses].filter(Boolean);
    if (responses.some(detectBotWall)) statuses.botwall = "fail";
    else if (responses.some((r) => !r.ok || r.status >= 500 || r.status === 429 || r.status === 408)) statuses.botwall = "unknown";
    else statuses.botwall = "pass";
    return result(domain, statuses, ctx.platform);
  }

  try {
    const deadline = new Promise((resolve) => {
      timer = setTimeout(() => {
        ctx.controller.abort();
        resolve(result(domain, { ...statuses }, ctx.platform));
      }, overallMs);
    });
    return await Promise.race([run(), deadline]);
  } catch {
    return result(domain, statuses, ctx.platform);
  } finally {
    clearTimeout(timer);
    ctx.controller.abort();
  }
}
