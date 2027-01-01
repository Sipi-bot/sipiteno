// Shared content classifier for page-read and web-page-markdown.
// Decides whether an HTTP 2xx upstream response is a real delivered result or a
// block / challenge / wall / empty-equivalent page. Runs inside tool.run(),
// which servePaid() calls before settlement and before the replay claim, so a
// rejected page is never charged and never consumes the payment.
//
// The emptiness decision uses only the text the tool actually returns.
// Wall / challenge / login / cookie checks use the page's visible text: hidden
// elements (hidden, aria-hidden, display:none, visibility:hidden) and
// link-dense navigation blocks (nav, ul, ol and div menus) are removed first,
// so padding cannot push a wall past the short-page limit.

const ZERO_WIDTH = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFE00-\uFE0F\uFEFF]/g;
const SHORT_PAGE_CHARS = 1000;
const INDEPENDENT_TEXT_CHARS = 200;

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
const stripTags = (html) => String(html || "").replace(/<[^>]+>/g, " ");
const decodeBasic = (s) => String(s || "").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

function isHiddenAttrs(attrs) {
  if (/(^|\s)hidden(\s|=|$)/i.test(attrs)) return true;
  if (/aria-hidden\s*=\s*["']?true/i.test(attrs)) return true;
  const st = attrs.match(/style\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const style = st ? (st[2] ?? st[3] ?? st[4] ?? "") : "";
  return /display\s*:\s*none|visibility\s*:\s*hidden/i.test(style);
}

// Remove elements that are not visible to a reader.
export function stripHiddenHtml(html) {
  const src = String(html || "");
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g;
  let out = "";
  let last = 0;
  let m;
  while ((m = tagRe.exec(src))) {
    const [, closing, nameRaw, attrs] = m;
    const name = nameRaw.toLowerCase();
    if (closing || VOID.has(name) || /\/\s*$/.test(attrs) || name === "script" || name === "style") continue;
    if (!isHiddenAttrs(attrs)) continue;
    out += src.slice(last, m.index) + " ";
    const inner = new RegExp("<(/?)" + name + "\\b[^>]*>", "gi");
    inner.lastIndex = tagRe.lastIndex;
    let depth = 1;
    let end = src.length;
    let n;
    while ((n = inner.exec(src))) {
      if (n[1]) { depth--; if (depth === 0) { end = n.index + n[0].length; break; } }
      else if (!/\/\s*>$/.test(n[0])) depth++;
    }
    last = end;
    tagRe.lastIndex = end;
  }
  return out + src.slice(last);
}

// Remove blocks that are mostly navigation links, including plain <div> menus.
export function stripLinkDenseBlocks(html) {
  let h = String(html || "");
  const blockRe = /<(div|ul|ol|section|menu)\b[^>]*>(?:(?!<(?:div|ul|ol|section|menu)\b)[\s\S])*?<\/\1>/gi;
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    h = h.replace(blockRe, (block) => {
      const anchors = block.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
      if (anchors.length < 4) return block;
      const total = meaningful(normalizeText(decodeBasic(stripTags(block))));
      const linked = meaningful(normalizeText(decodeBasic(anchors.map(stripTags).join(" "))));
      if (total > 0 && linked / total >= 0.6) { changed = true; return " "; }
      return block;
    });
    if (!changed) break;
  }
  h = h.replace(/(?:\s*<div\b[^>]*>\s*<a\b[^>]*>[\s\S]*?<\/a>\s*<\/div>){4,}/gi, " ");
  return h;
}

function visibleHtml(raw) {
  let h = String(raw || "").replace(/<!--[\s\S]*?-->/g, " ");
  h = h.replace(/<(script|style|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ");
  h = stripHiddenHtml(h);
  h = h.replace(/<(nav|footer|aside)\b[\s\S]*?<\/\1>/gi, " ");
  h = stripLinkDenseBlocks(h);
  return h;
}

function hasContentIframe(raw) {
  // Ignore tracking iframes, which are hidden or tiny, and iframes in comments.
  const src = String(raw || "").replace(/<!--[\s\S]*?-->/g, " ").replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ").replace(/<(script|template)\b[\s\S]*?<\/\1>/gi, " ");
  const tags = src.match(/<iframe\b[^>]*>/gi) || [];
  return tags.some((tag) => {
    if (isHiddenAttrs(tag)) return false;
    if (/\b(?:width|height)\s*=\s*["']?[01](?:px)?(?:["'\s>]|$)/i.test(tag)) return false;
    if (/googletagmanager\.com|\/ns\.html/i.test(tag)) return false;
    return true;
  });
}

function htmlText(h) {
  return normalizeText(decodeBasic(stripTags(String(h || "").replace(/<\/?(p|div|li|h[1-6]|tr|section|article|br)\b[^>]*>/gi, " \n "))));
}

function cleanExtracted(text) {
  const lines = String(text || "").split(/\n+/);
  const kept = [];
  for (const line of lines) {
    const l = normalizeText(line.replace(/\]\([^)]*\)/g, "]").replace(/[#*_\x60>\[\]|]+/g, " "));
    if (!l) continue;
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

// Whole title plus its separated segments ("Sign in | Brand", "404 - Page not found").
function titleSegments(label) {
  const t = normalizeText(label).replace(/[.!]+$/, "").trim();
  if (!t) return [];
  const parts = t.split(/\s*[|\u00b7\u2022]\s*|\s+[-\u2013\u2014:]\s+|\s*[\u2013\u2014]\s*|:\s+/).map((s) => s.replace(/[.!]+$/, "").trim()).filter(Boolean);
  return [t, ...parts];
}

const ERROR_META_KEYS = /^(error|errors|message|msg|detail|details|status|status_?code|code|reason|success|ok|title|type|timestamp|time|path|request_?id|trace_?id|instance|method)$/i;

function jsonVerdict(value) {
  if (value === null) return "json_null";
  if (Array.isArray(value)) return value.length === 0 ? "json_empty_array" : null;
  if (typeof value !== "object") {
    if (typeof value === "string") return meaningful(normalizeText(value)) === 0 ? "json_empty_string" : null;
    return null;
  }
  const keys = Object.keys(value);
  if (!keys.length) return "json_empty_object";
  // Judge by explicit error/status/success fields, never by words inside a description.
  if (value.success === false || value.ok === false) return "json_error";
  for (const k of ["status", "statusCode", "status_code", "code"]) {
    const v = value[k];
    const n = typeof v === "number" ? v : typeof v === "string" && /^\d{3}$/.test(v) ? Number(v) : null;
    if (n !== null && n >= 400) return "json_error";
    if (typeof v === "string" && /^(error|fail|failed|failure)$/i.test(v)) return "json_error";
  }
  const hasError = (typeof value.error === "string" && value.error.trim() !== "") || value.error === true
    || (value.error && typeof value.error === "object") || (Array.isArray(value.errors) && value.errors.length > 0);
  if (hasError && keys.every((k) => ERROR_META_KEYS.test(k))) return "json_error";
  if (hasError && keys.length <= 3 && !keys.some((k) => /^(data|result|results|items|content)$/i.test(k))) return "json_error";
  return null;
}

// Title rules match a whole title or a whole separated segment.
const TITLE_RULES = [
  ["cloudflare_challenge", /^(just a moment|attention required!?|checking your browser|verifying you are human|one more step|nur einen moment|un momento|un instant)(\.\.\.|!)?$/i, "challenge"],
  ["captcha_or_robot_check", /^(captcha|robot check|are you a robot\??|verify you are human|human verification|security check)$/i, "challenge"],
  ["waf_block_page", /^(access denied|forbidden|request blocked|blocked|403 forbidden|error 403|you have been blocked|zugriff verweigert|acceso denegado|acc[eè]s refus[eé]|доступ заборонено)$/i, "denied"],
  ["login_wall", /^(sign in|log in|login|signin|please (sign|log) in|authentication required|members only|anmelden|iniciar sesi[oó]n|connexion|увійти)$/i, "wall"],
  ["cookie_wall", /^(cookies? (required|consent|settings)|consent required|before you continue)$/i, "wall"],
  ["soft_404", /^(404|404 not found|error 404|page not found|not found|page doesn't exist|page does not exist|seite nicht gefunden|nicht gefunden|p[aá]gina no encontrada|no encontrada|page introuvable|introuvable|сторінку не знайдено|не знайдено|oops!?)$/i, "notfound"],
  ["parked_domain", /^(domain (is )?for sale|parked( domain| free)?|buy this domain|domain parking)$/i, "parked"],
  ["server_error", /^(internal server error|bad gateway|service unavailable|50[0234]|error 50[0234])$/i, "error"],
];

const CHALLENGE_BODY = /just a moment\.\.\.|nur einen moment\.\.\.|checking (your browser|if the site connection is secure|the site connection is secure)|enable javascript and cookies to continue|verify(ing)? you('re| are) (a )?human|needs to review the security of your connection|please complete the security check|ddos protection by|performance & security by cloudflare|wird überprüft/i;
const ROBOT_BODY = /\b(are you a robot|verify (that )?you('re| are) (a )?human|unusual traffic|complete the captcha|please solve the captcha|solve this (task|puzzle|captcha) to continue|press (&|and) hold|robot check|complete the verification below)\b/i;
const DENIAL_BODY = /\b(you don't have permission to access|you do not have permission to access|you are not authorized|you are not authorised|not authorized to (view|access)|access to this (page|resource) (is|was) denied|request blocked|you have been blocked|your request has been blocked|permission denied)\b|(^|[.!|]\s*)access denied\s*([.!|:]|$)/i;
const LOGIN_WALL_BODY = /\b(please (sign|log) ?in to (view|continue|read|access|see)|you must (sign|log) ?in to (view|continue|read|access)|you need to (sign|log) ?in to (view|continue|read|access)|(sign|log) ?in to (view|continue|read) this|login required|must be logged in to (view|continue|read)|create an account to (view|continue reading|read))\b/i;
const COOKIE_WALL_BODY = /(?:\b((must|need to|have to|required to) accept (the |all )?cookies|accept (the |all )?cookies to (continue|proceed|view|read)|enable cookies to continue|cookies (are )?required( to (continue|view|read))?)\b)/i;
// Non-English blocking phrases. No \b here: it does not work next to Cyrillic.
const LOCALIZED_COOKIE_WALL = /(?:(?:sie müssen|muss|müssen|bitte)\s+(?:\S+\s+){0,3}cookies?\s+(?:akzeptieren|zustimmen|zulassen|aktivieren)|(?:akzeptieren|aktivieren)\s+sie\s+(?:\S+\s+){0,3}cookies?|cookies?\s+(?:akzeptieren|aktivieren|zulassen|zustimmen)\s*,?\s*(?:um|bevor)|(?:deve|debes|debe|deben|debéis|tiene que|tienes que|es necesario|por favor)\s+(?:aceptar|activar|habilitar)\s+(?:las\s+|todas las\s+)?cookies|acept(?:e|a|ar)\s+(?:las\s+|todas las\s+)?cookies\s+para\s+(?:continuar|seguir|ver|leer|acceder)|cookies\s+(?:son\s+)?necesarias\s+para\s+(?:continuar|seguir|ver|leer)|(?:vous devez|vous devez impérativement|il faut|il est nécessaire d'|veuillez)\s*accepter\s+(?:les\s+|tous les\s+)?cookies|accept(?:ez|er)\s+(?:les\s+|tous les\s+)?cookies\s+pour\s+(?:continuer|lire|voir|accéder)|(?:activez|activer)\s+les\s+cookies\s+pour\s+(?:continuer|lire|voir|accéder)|(?:потрібно|необхідно|мусите|повинен|повинні|будь ласка)(?:\s+\S+){0,3}\s+(?:прийняти|прийміть|погодитися|погодитись|увімкнути|увімкніть|дозволити)(?:\s+\S+){0,3}\s+(?:файли\s+)?(?:cookie|кукі|куки)|(?:прийміть|прийняти|увімкніть)\s+(?:всі\s+|усі\s+)?(?:файли\s+)?(?:cookie|кукі|куки)(?:\S*)?\s*,?\s*(?:щоб|для))(?:\s|$|[^\p{L}])/iu;
const COOKIE_WALL = { test: (t) => COOKIE_WALL_BODY.test(t) || LOCALIZED_COOKIE_WALL.test(t) };
const NOT_FOUND_BODY = /\b(page not found|page (you are looking for|you requested|you were looking for) (does not|doesn't|could not|cannot|can't) (be found|exist)|404 not found|this page (does not|doesn't) exist|no longer exists|couldn'?t find what you were looking for|could not find what you were looking for|seite nicht gefunden|angeforderte seite .{0,40}nicht|p[aá]gina no encontrada|la p[aá]gina que buscas no existe|page introuvable|la page demand[eé]e n'existe pas|сторінк[уа] не знайдено)\b|^404\b/i;
const PARKED_BODY = /(?:^|[^\p{L}])(this domain (name )?(is|may be) for sale|buy this domain|domain (is )?parked|parked (free|domain)|is parked free|the domain .{0,80} is for sale|inquire about this domain|diese domain (steht )?zum verkauf|kaufen sie diese domain|dominio est[aá] en venta|compra este dominio|nom de domaine est [aà] vendre|домен продається|купіть цей домен)/i;
const JS_WALL_BODY = /\b(please enable javascript|you need to enable javascript|enable javascript to (continue|run|view)|javascript (is )?required to (continue|view|use)|javascript is disabled)\b/i;
const SERVER_ERROR_BODY = /^(internal server error|bad gateway|service unavailable)\b/i;

const ACTIVE_CHALLENGE = /cf-chl\b|cf-browser-verification|_cf_chl_opt|cf_chl_prog|px-captcha|_incapsula_resource|distil_r_captcha|datadome.{0,40}captcha/i;
const TURNSTILE = /cf-turnstile|challenges\.cloudflare\.com\/turnstile/i;
const RECAPTCHA_FRAME = /<iframe\b[^>]*src=["'][^"']*(recaptcha|hcaptcha)/i;
const PASSWORD_INPUT = /<input\b[^>]*type\s*=\s*["']?password/i;

function hasArticleBody(visible) {
  const re = /<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(visible))) {
    const inner = m[2].replace(/<form\b[\s\S]*?<\/form>/gi, " ");
    if (meaningful(htmlText(stripLinkDenseBlocks(inner))) >= 300) return true;
  }
  return false;
}

const fail = (reason) => ({
  ok: false,
  error: reason === "soft_404" ? "page_not_found" : reason === "empty_content" || reason === "js_shell" ? "empty_content" : "bot_wall_or_block_page",
  reason,
});

/**
 * @returns {{ ok: true } | { ok: false, error: string, reason: string }}
 */
export function classifyContent({ status = 200, contentType = "", raw = "", title = null, text = "", headers = null } = {}) {
  const ct = String(contentType || "").toLowerCase();
  const rawStr = String(raw || "");
  const isJson = /json/.test(ct);
  const isPlain = /^text\/plain/.test(ct);
  const isHtml = !isJson && !isPlain;

  const trimmedRaw = normalizeText(rawStr);
  if (isJson || /^[\[{]/.test(trimmedRaw) || trimmedRaw === "null") {
    let parsed; let parsedOk = false;
    try { parsed = JSON.parse(rawStr); parsedOk = true; } catch { /* not JSON */ }
    if (parsedOk) {
      const v = jsonVerdict(parsed);
      if (v) return v === "json_error" ? { ok: false, error: "upstream_error_payload", reason: v } : { ok: false, error: "empty_content", reason: v };
      if (typeof parsed === "object") return { ok: true };
    } else if (isJson) {
      return { ok: false, error: "upstream_error_payload", reason: "json_unparseable" };
    }
  }

  // Emptiness: only the text that is actually delivered.
  const delivered = cleanExtracted(text);
  if (meaningful(delivered) === 0) return { ok: false, error: "empty_content", reason: "no_meaningful_text" };

  const pageTitle = titleOf(rawStr, title);
  const visible = isHtml ? visibleHtml(rawStr) : "";
  const h1 = isHtml ? firstHeading(visible) : "";
  let body = isHtml ? cleanExtracted(htmlText(visible)) : delivered;
  if (meaningful(body) === 0) body = delivered;
  const short = body.length < SHORT_PAGE_CHARS;
  const article = isHtml && hasArticleBody(visible);
  const mitigated = headers && typeof headers.get === "function" ? String(headers.get("cf-mitigated") || "") : "";
  const passwordForm = isHtml && PASSWORD_INPUT.test(rawStr);

  if (isHtml) {
    if (/challenge/i.test(mitigated)) return fail("cloudflare_challenge");
    if (ACTIVE_CHALLENGE.test(rawStr)) return fail("challenge_markup");
    // The passive /cdn-cgi/challenge-platform/scripts/jsd script alone is not a challenge.
    if ((TURNSTILE.test(rawStr) || RECAPTCHA_FRAME.test(rawStr)) && !article && meaningful(body) < 400) return fail("captcha_or_robot_check");
  }

  // A cookie-wall label used only as the main heading is a title, not evidence
  // that the body blocks access.
  const cookieLabel = TITLE_RULES.find(([reason]) => reason === "cookie_wall")[1];
  let cookieBody = body;
  if (isHtml && h1 && titleSegments(h1).some((seg) => cookieLabel.test(seg))) {
    cookieBody = cleanExtracted(htmlText(visible.replace(/<h1[\s>][\s\S]*?<\/h1>/i, " ")));
  }
  const labels = [pageTitle, h1].filter(Boolean);
  const segs = labels.flatMap(titleSegments);
  const titleReason = (kind) => (TITLE_RULES.find(([, re, k]) => k === kind && segs.some((s) => re.test(s))) || [])[0];

  // Structural walls at any length, when there is no separate article body.
  if (!article) {
    if (passwordForm && (titleReason("wall") === "login_wall" || /\b(sign in|log ?in|anmelden)\b/i.test(h1) || LOGIN_WALL_BODY.test(body))) return fail("login_wall");
    if (CHALLENGE_BODY.test(body.slice(0, 600))) return fail("cloudflare_challenge");
    if (COOKIE_WALL.test(cookieBody)) return fail("cookie_wall");
    if (LOGIN_WALL_BODY.test(body) && (short || /\b(view|read) this (page|article|content)\b/i.test(body))) return fail("login_wall");
    if (NOT_FOUND_BODY.test(body) && body.length < 2500) return fail("soft_404");
    if (PARKED_BODY.test(body) && body.length < 2500) return fail("parked_domain");
    if (ROBOT_BODY.test(body) && body.length < 2500) return fail("captcha_or_robot_check");
  }
  if (titleReason("denied") && DENIAL_BODY.test(body)) return fail("waf_block_page");

  for (const [reason, re, kind] of TITLE_RULES) {
    const hit = segs.find((s) => re.test(s));
    if (!hit) continue;
    let agrees = false;
    if (kind === "challenge") agrees = CHALLENGE_BODY.test(body) || ROBOT_BODY.test(body) || short;
    else if (kind === "notfound") agrees = NOT_FOUND_BODY.test(body) || meaningful(body) < 300;
    else if (kind === "denied") agrees = DENIAL_BODY.test(body);
    else if (kind === "parked") agrees = PARKED_BODY.test(body) || short;
    else if (reason === "cookie_wall") agrees = COOKIE_WALL.test(cookieBody);
    else if (kind === "wall") agrees = LOGIN_WALL_BODY.test(body) || COOKIE_WALL.test(cookieBody) || passwordForm;
    else agrees = short;
    if (/^oops!?$/i.test(hit) && !NOT_FOUND_BODY.test(body)) continue;
    if (agrees) return fail(reason);
  }

  if (short) {
    const hay = (labels.join(" ") + " " + body).trim();
    if (CHALLENGE_BODY.test(hay)) return fail("cloudflare_challenge");
    if (ROBOT_BODY.test(hay)) return fail("captcha_or_robot_check");
    if (DENIAL_BODY.test(hay)) return fail("waf_block_page");
    if (NOT_FOUND_BODY.test(hay)) return fail("soft_404");
    if (PARKED_BODY.test(hay)) return fail("parked_domain");
    if (SERVER_ERROR_BODY.test(body)) return fail("server_error");
    const independent = (phrase) => {
      const rest = body.split(/(?<=[.!?])\s+/).filter((x) => !phrase.test(x) && !/\bcookies?\b|кукі|\bnewsletter\b|\bsign up\b/i.test(x)).join(" ");
      return meaningful(rest);
    };
    if (!article && LOGIN_WALL_BODY.test(hay) && independent(LOGIN_WALL_BODY) < INDEPENDENT_TEXT_CHARS) return fail("login_wall");
    if (!article && COOKIE_WALL.test(cookieBody) && independent(COOKIE_WALL) < INDEPENDENT_TEXT_CHARS) return fail("cookie_wall");
    if (!article && JS_WALL_BODY.test(hay) && independent(JS_WALL_BODY) < INDEPENDENT_TEXT_CHARS) return fail("js_required");
    const hasScript = isHtml && /<script\b/i.test(rawStr);
    if (hasScript && /^(loading|loading\.\.\.|please wait|please wait\.\.\.)$/i.test(body)) return fail("js_shell");
    if (hasScript && meaningful(body) < 40 && /id=["'](root|app|__next|___gatsby)["']/i.test(rawStr)) return fail("js_shell");
  }
  // A page built around an iframe, with little text besides its headings, does
  // not deliver the embedded content.
  if (isHtml && hasContentIframe(rawStr)) {
    let rest = visible.replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/gi, " ");
    const restText = normalizeText(decodeBasic(stripTags(rest)));
    if (restText.length < INDEPENDENT_TEXT_CHARS) return { ok: false, error: "empty_content", reason: "iframe_only" };
  }
  if (isHtml && /<noscript\b/i.test(rawStr) && meaningful(body) < 40 && /enable javascript/i.test(rawStr)) return fail("js_shell");
  if (Number(status) >= 400) return { ok: false, error: "origin_http_" + status, reason: "http_error" };
  return { ok: true };
}

export function noChargeNote(c) {
  if (c.error === "empty_content") return "the page contained no readable content, so no payment was taken";
  if (c.error === "page_not_found") return "the site answered with a not-found page instead of content, so no payment was taken";
  if (c.error === "upstream_error_payload") return "the site returned an error payload instead of content, so no payment was taken";
  return "the site served a block, challenge or wall page instead of content, so no payment was taken";
}
