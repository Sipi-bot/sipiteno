// Shared content classifier for page-read and web-page-markdown.
// Decides whether an HTTP 2xx upstream response is a real delivered result or a
// block / challenge / wall / empty-equivalent page. Runs inside tool.run(),
// which servePaid() calls before settlement and before the replay claim, so a
// rejected page is never charged and never consumes the payment.
//
// Detection uses page structure (challenge markers, headers, title, heading)
// and, for phrase checks, only pages whose meaningful text is short, so a long
// article that merely mentions CAPTCHA, "access denied" or "log in" still passes.

const ZERO_WIDTH = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFE00-\uFE0F\uFEFF]/g;
const SHORT_PAGE_CHARS = 1000;

export function normalizeText(s) {
  return String(s ?? "")
    .normalize("NFKC")
    .replace(ZERO_WIDTH, "")
    .replace(/\u2026/g, "...")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

const meaningful = (s) => (String(s).match(/[\p{L}\p{N}]/gu) || []).length;

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ");
}

// Remove boilerplate blocks (nav, footer, aside, cookie/consent banners) from raw HTML.
export function stripBoilerplateHtml(html) {
  let h = String(html || "").replace(/<!--[\s\S]*?-->/g, " ");
  h = h.replace(/<(script|style|noscript|svg|template|iframe|nav|footer|aside|head)\b[\s\S]*?<\/\1>/gi, " ");
  h = h.replace(/<([a-z][a-z0-9]*)\b[^>]*(?:id|class|aria-label)=["'][^"']*(?:cookie|consent|gdpr|cmp-|onetrust|cc-banner|cc-window)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, " ");
  return h;
}

// Drop markdown decoration and boilerplate lines (menus, cookie notices) from extracted text.
function cleanExtracted(text) {
  const lines = String(text || "").split(/\n+/);
  const kept = [];
  for (const line of lines) {
    const l = normalizeText(line.replace(/\]\([^)]*\)/g, "]").replace(/[#*_`>\[\]|-]+/g, " "));
    if (!l) continue;
    if (l.length < 220 && /\b(cookies?|consent)\b/i.test(l) && /\b(accept|agree|allow|manage|preferences|settings|we use|uses|reject|decline)\b/i.test(l)) continue;
    if (/^(?:(?:home|menu|about|about us|contact|contact us|login|log in|sign in|sign up|register|search|privacy|privacy policy|terms|terms of service|blog|shop|cart|skip to (?:main )?content)\s*)+$/i.test(l)) continue;
    kept.push(l);
  }
  return kept.join(" ").trim();
}

function firstHeading(raw) {
  const m = String(raw || "").match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  return m ? normalizeText(stripTags(m[1])) : "";
}

function titleOf(raw, title) {
  if (title) return normalizeText(title);
  const m = String(raw || "").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return m ? normalizeText(stripTags(m[1])) : "";
}

const ERROR_KEYS = /^(error|errors|message|msg|detail|details|status|status_?code|code|reason|success|ok|title|type)$/i;
const ERROR_WORDS = /\b(error|forbidden|unauthori[sz]ed|denied|not found|blocked|invalid|failed|failure|unavailable|bad request|too many requests|rate limit\w*|internal server error|bad gateway|timeout)\b/i;

function jsonVerdict(value) {
  if (value === null) return "json_null";
  if (Array.isArray(value)) return value.length === 0 ? "json_empty_array" : null;
  if (typeof value !== "object") {
    if (typeof value === "string") return meaningful(normalizeText(value)) === 0 ? "json_empty_string" : null;
    return null;
  }
  const keys = Object.keys(value);
  if (!keys.length) return "json_empty_object";
  if (keys.some((k) => !ERROR_KEYS.test(k))) return null;
  if (value.error || (Array.isArray(value.errors) && value.errors.length)) return "json_error";
  if (value.success === false || value.ok === false) return "json_error";
  for (const k of ["status", "statusCode", "status_code", "code"]) {
    const v = value[k];
    const n = typeof v === "number" ? v : typeof v === "string" && /^\d{3}$/.test(v) ? Number(v) : null;
    if (n !== null && n >= 400) return "json_error";
    if (typeof v === "string" && /^(error|fail|failed|failure)$/i.test(v)) return "json_error";
  }
  const msg = ["message", "msg", "detail", "details", "reason", "title"].map((k) => (typeof value[k] === "string" ? value[k] : "")).join(" ");
  if (ERROR_WORDS.test(msg)) return "json_error";
  return null;
}

// Title / heading phrases: the page names itself as a block, challenge or wall.
const TITLE_RULES = [
  ["cloudflare_challenge", /^(just a moment|attention required|checking your browser|security check|verifying you are human|one more step)\b/i],
  ["captcha_or_robot_check", /^(captcha|robot check|are you a robot\??|verify you are human|human verification|security check)$/i],
  ["waf_block_page", /^(access denied|forbidden|request blocked|blocked|403\b|error 403|you have been blocked)/i],
  ["login_wall", /^(sign in|log in|login|signin|please (sign|log) in|authentication required|members only)\b/i],
  ["cookie_wall", /^(cookies? (required|consent|settings)|consent required|before you continue)\b/i],
  ["soft_404", /\b(404|page not found|not found|page doesn't exist|page does not exist)\b/i],
  ["parked_domain", /\b(domain (is )?for sale|parked( domain| free)?|buy this domain|domain parking|hugedomains|sedo|dan\.com)\b/i],
  ["server_error", /^(internal server error|bad gateway|service unavailable|50[0234]\b|error 50[0234])/i],
];

// Body phrases, applied only when the meaningful text is short.
const BODY_RULES = [
  ["cloudflare_challenge", /just a moment\.\.\.|checking (your|if the site connection is secure)|enable javascript and cookies to continue|verify(ing)? you are human|needs to review the security of your connection|please complete the security check|ddos protection by|performance & security by cloudflare/i],
  ["captcha_or_robot_check", /\b(are you a robot|verify (that )?you are (a )?human|unusual traffic|complete the captcha|please solve the captcha|press (&|and) hold|robot check)\b/i],
  ["waf_block_page", /\b(request blocked|you have been blocked|your request has been blocked|you don't have permission to access|you do not have permission to access|sorry, you have been blocked)\b|(^|[.!|]\s*)access denied\s*([.!|:]|$)/i],
  ["login_wall", /\b((please|you must|you need to|you'll need to|you have to) (sign|log) ?in|(sign|log) ?in (to|required|first)|login required|must be logged in|create an account to (view|continue|read))\b/i],
  ["cookie_wall", /\b((must|need to|have to|required to) accept (the |all )?cookies|accept (the |all )?cookies to (continue|proceed|view|read)|enable cookies to continue|cookies (are )?required)\b/i],
  ["soft_404", /\b(page not found|page (you are looking for|you requested) (does not|doesn't|could not|cannot|can't) (be found|exist)|404 not found|this page (does not|doesn't) exist|no longer exists)\b|^404\b/i],
  ["parked_domain", /\b(this domain (name )?(is|may be) for sale|buy this domain|domain (is )?parked|parked (free|domain)|is parked free|the domain .{0,80} is for sale|inquire about this domain)\b/i],
  ["js_required", /\b((please )?enable javascript|javascript (is )?(required|disabled)|you need to enable javascript|requires javascript)\b/i],
  ["server_error", /^(internal server error|bad gateway|service unavailable|an error occurred)\b/i],
];

const STRUCTURAL = /cf-chl|challenge-platform|cf-browser-verification|_cf_chl_opt|cf_chl_prog|px-captcha|_incapsula_resource|distil_r_captcha|datadome.{0,40}captcha/i;

/**
 * @returns {{ ok: true } | { ok: false, error: string, reason: string }}
 */
export function classifyContent({ status = 200, contentType = "", raw = "", title = null, text = "", headers = null } = {}) {
  const ct = String(contentType || "").toLowerCase();
  const rawStr = String(raw || "");
  const isJson = /json/.test(ct);
  const isPlain = /^text\/plain/.test(ct);
  const isHtml = !isJson && !isPlain;

  // JSON: parse and reject null, empty containers and error payloads.
  const trimmedRaw = normalizeText(rawStr);
  if (isJson || /^[\[{]/.test(trimmedRaw) || trimmedRaw === "null") {
    let parsed; let parsedOk = false;
    try { parsed = JSON.parse(rawStr); parsedOk = true; } catch { /* not JSON */ }
    if (parsedOk) {
      const v = jsonVerdict(parsed);
      if (v) return { ok: false, error: v.startsWith("json_e") || v === "json_error" ? "upstream_error_payload" : "empty_content", reason: v };
      if (typeof parsed === "object") return { ok: true };
    } else if (isJson) {
      return { ok: false, error: "upstream_error_payload", reason: "json_unparseable" };
    }
  }

  // Meaningful text: prefer extracted text, fall back to boilerplate-stripped HTML.
  const rawBody = normalizeText(String(text || "").replace(/\]\([^)]*\)/g, "]").replace(/[#*_`>\[\]|]+/g, " "));
  let body = cleanExtracted(text);
  if (isHtml && meaningful(body) === 0) body = cleanExtracted(normalizeText(stripTags(stripBoilerplateHtml(rawStr))));
  if (meaningful(body) === 0) {
    // Forms: page-read drops <form> contents; a contact page may keep its details there.
    const formText = isHtml ? normalizeText(stripTags(stripBoilerplateHtml(rawStr).replace(/<(input|select|textarea|button)\b[^>]*>/gi, " "))) : "";
    if (meaningful(formText) === 0) return { ok: false, error: "empty_content", reason: "no_meaningful_text" };
    body = formText;
  }

  const pageTitle = titleOf(rawStr, title);
  const h1 = isHtml ? firstHeading(rawStr) : "";
  const short = body.length < SHORT_PAGE_CHARS;

  if (isHtml) {
    const mitigated = headers && typeof headers.get === "function" ? String(headers.get("cf-mitigated") || "") : "";
    if (/challenge/i.test(mitigated)) return { ok: false, error: "bot_wall_or_block_page", reason: "cloudflare_challenge" };
    if (STRUCTURAL.test(rawStr) && (short || /cf-chl|challenge-platform|_cf_chl_opt/i.test(rawStr))) {
      return { ok: false, error: "bot_wall_or_block_page", reason: "challenge_markup" };
    }
  }

  for (const label of [pageTitle, h1]) {
    if (!label) continue;
    for (const [reason, re] of TITLE_RULES) {
      // A title alone only condemns the page when the page itself is short, or the
      // title is a challenge/parked/404 title that content pages do not carry.
      if (re.test(label) && (short || /cloudflare_challenge|parked_domain|soft_404|captcha_or_robot_check/.test(reason) || (reason === "waf_block_page" && /permission to access|reference #/i.test(body)))) {
        return { ok: false, error: reason === "soft_404" ? "page_not_found" : "bot_wall_or_block_page", reason };
      }
    }
  }

  if (short) {
    const hay = (pageTitle + " " + h1 + " " + body + " " + rawBody).trim();
    for (const [reason, re] of BODY_RULES) {
      if (reason === "cookie_wall" && re.test(hay)) {
        // A consent banner on a real article is not a cookie wall: drop banner-like
        // sentences and see whether meaningful article text remains.
        const rest = rawBody.split(/(?<=[.!?])\s+|\s*[|\n]\s*/).filter((x) => !/\bcookies?\b|\bconsent\b/i.test(x)).join(" ");
        if (meaningful(rest) >= 200) continue;
      }
      if (re.test(hay)) return { ok: false, error: reason === "soft_404" ? "page_not_found" : "bot_wall_or_block_page", reason };
    }
    const hasScript = isHtml && /<script\b/i.test(rawStr);
    if (hasScript && /^(loading|loading\.\.\.|please wait|please wait\.\.\.)$/i.test(body)) {
      return { ok: false, error: "bot_wall_or_block_page", reason: "js_shell" };
    }
    if (hasScript && meaningful(body) < 40 && /id=["'](root|app|__next|___gatsby)["']/i.test(rawStr)) {
      return { ok: false, error: "empty_content", reason: "js_shell" };
    }
  }
  if (Number(status) >= 400) return { ok: false, error: "origin_http_" + status, reason: "http_error" };
  return { ok: true };
}

export function noChargeNote(c) {
  if (c.error === "empty_content") return "the page contained no readable content, so no payment was taken";
  if (c.error === "page_not_found") return "the site answered with a not-found page instead of content, so no payment was taken";
  if (c.error === "upstream_error_payload") return "the site returned an error payload instead of content, so no payment was taken";
  return "the site served a block, challenge or wall page instead of content, so no payment was taken";
}
