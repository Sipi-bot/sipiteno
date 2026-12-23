// Static WCAG 2.2 A/AA accessibility audit of one public HTML page.
import crypto from "node:crypto";
import { fetchPublicHtml, validateHttpsUrl, snippet } from "./html-audit-fetch.mjs";

export const DISCLAIMER =
  "Automated static WCAG 2.2 A/AA checks on public HTML; not a substitute for a full accessibility audit or legal advice.";

function attr(tag, name) {
  const re = new RegExp("\\b" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i");
  const m = String(tag).match(re);
  if (!m) return null;
  return (m[2] ?? m[3] ?? m[4] ?? "").trim();
}

function innerText(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function accessibleName(tag, inner) {
  return (
    attr(tag, "aria-label") ||
    attr(tag, "title") ||
    attr(tag, "alt") ||
    innerText(inner) ||
    ""
  ).trim();
}

function findAll(html, re) {
  const out = [];
  const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m;
  while ((m = r.exec(html))) out.push({ match: m[0], index: m.index, groups: m });
  return out;
}

function rule(id, wcag, ok, evidence, detail) {
  return { id, wcag, status: ok ? "pass" : "fail", evidence: evidence || null, detail };
}

export function auditWcagHtml(html) {
  const src = String(html || "");
  const rules = [];

  const htmlTag = (src.match(/<html\b[^>]*>/i) || [""])[0];
  const lang = attr(htmlTag, "lang") || attr(htmlTag, "xml:lang");
  rules.push(rule("page_lang", "3.1.1", Boolean(lang), lang ? snippet(src, src.search(/<html\b/i)) : snippet(src, 0), lang ? "html lang=" + lang : "html element has no lang attribute"));

  const titleM = src.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleM ? innerText(titleM[1]) : "";
  rules.push(rule("page_title", "2.4.2", Boolean(title), titleM ? snippet(src, titleM.index) : null, title ? "title present" : "missing or empty title"));

  const imgs = findAll(src, /<img\b[^>]*>/i);
  const imgMissing = imgs.filter((x) => {
    const a = attr(x.match, "alt");
    return a === null;
  });
  rules.push(rule("image_alt", "1.1.1", imgMissing.length === 0, imgMissing[0] ? snippet(src, imgMissing[0].index) : null, imgMissing.length ? imgMissing.length + " img without alt" : "all images have alt"));

  const inputs = findAll(src, /<(input|select|textarea)\b[^>]*>/i).filter((x) => {
    const t = (attr(x.match, "type") || "text").toLowerCase();
    return !["hidden", "submit", "button", "reset", "image"].includes(t);
  });
  const unlabeled = [];
  for (const inp of inputs) {
    const id = attr(inp.match, "id");
    const aria = attr(inp.match, "aria-label") || attr(inp.match, "aria-labelledby") || attr(inp.match, "title");
    const wrapped = /<label\b[^>]*>[\s\S]*$/.test(src.slice(Math.max(0, inp.index - 200), inp.index)) && /<\/label>/i.test(src.slice(inp.index, inp.index + 200));
    const forLabel = id && new RegExp("<label\\b[^>]*\\bfor\\s*=\\s*[\"']?" + id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(src);
    if (!aria && !wrapped && !forLabel) unlabeled.push(inp);
  }
  rules.push(rule("form_labels", "1.3.1", unlabeled.length === 0, unlabeled[0] ? snippet(src, unlabeled[0].index) : null, unlabeled.length ? unlabeled.length + " unlabeled form controls" : "form controls have labels"));

  const links = findAll(src, /<a\b[^>]*>[\s\S]*?<\/a>/i);
  const emptyLinks = links.filter((x) => {
    const open = (x.match.match(/<a\b[^>]*>/i) || [""])[0];
    const inner = x.match.replace(/^<a\b[^>]*>/i, "").replace(/<\/a>$/i, "");
    return !accessibleName(open, inner);
  });
  rules.push(rule("link_name", "2.4.4", emptyLinks.length === 0, emptyLinks[0] ? snippet(src, emptyLinks[0].index) : null, emptyLinks.length ? emptyLinks.length + " links without an accessible name" : "links have accessible names"));

  const buttons = [
    ...findAll(src, /<button\b[^>]*>[\s\S]*?<\/button>/i),
    ...findAll(src, /<input\b[^>]*type\s*=\s*["']?(button|submit|reset)["']?[^>]*>/i),
  ];
  const emptyButtons = buttons.filter((x) => {
    const open = (x.match.match(/<(button|input)\b[^>]*>/i) || [""])[0];
    const inner = x.match.replace(/^<(button|input)\b[^>]*>/i, "").replace(/<\/button>$/i, "");
    const name = accessibleName(open, inner) || attr(open, "value");
    return !name;
  });
  rules.push(rule("button_name", "4.1.2", emptyButtons.length === 0, emptyButtons[0] ? snippet(src, emptyButtons[0].index) : null, emptyButtons.length ? emptyButtons.length + " buttons without an accessible name" : "buttons have accessible names"));

  const iframes = findAll(src, /<iframe\b[^>]*>/i);
  const iframeMissing = iframes.filter((x) => !attr(x.match, "title"));
  rules.push(rule("iframe_title", "4.1.2", iframeMissing.length === 0, iframeMissing[0] ? snippet(src, iframeMissing[0].index) : null, iframeMissing.length ? iframeMissing.length + " iframes without title" : "iframes have titles"));

  const ids = [];
  const idRe = /\bid\s*=\s*["']([^"']+)["']/gi;
  let im;
  while ((im = idRe.exec(src))) ids.push(im[1]);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  rules.push(rule("duplicate_ids", "4.1.1", dup.length === 0, dup[0] || null, dup.length ? "duplicate id " + dup[0] : "ids are unique"));

  const heads = [];
  const hRe = /<h([1-6])\b[^>]*>/gi;
  let hm;
  while ((hm = hRe.exec(src))) heads.push(Number(hm[1]));
  let skip = false;
  for (let i = 1; i < heads.length; i++) if (heads[i] > heads[i - 1] + 1) skip = true;
  rules.push(rule("heading_hierarchy", "1.3.1", !skip, heads.length ? "h" + heads.join(",h") : null, skip ? "heading level skipped" : "heading levels do not skip"));

  const viewport = (src.match(/<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i) || [""])[0];
  const zoomBlocked = /user-scalable\s*=\s*no/i.test(viewport) || /maximum-scale\s*=\s*1(\.0+)?\b/i.test(viewport);
  rules.push(rule("zoom_blocking", "1.4.4", !zoomBlocked, viewport || null, zoomBlocked ? "viewport blocks zoom" : "zoom is not blocked"));

  const posTab = findAll(src, /\btabindex\s*=\s*["']?[1-9]\d*/i);
  rules.push(rule("positive_tabindex", "2.4.3", posTab.length === 0, posTab[0] ? snippet(src, posTab[0].index) : null, posTab.length ? "positive tabindex found" : "no positive tabindex"));

  const autoplay = findAll(src, /<(audio|video)\b[^>]*\bautoplay\b[^>]*>/i);
  rules.push(rule("autoplaying_media", "1.4.2", autoplay.length === 0, autoplay[0] ? snippet(src, autoplay[0].index) : null, autoplay.length ? "autoplaying media found" : "no autoplaying media"));

  const refresh = src.match(/<meta\b[^>]*http-equiv\s*=\s*["']refresh["'][^>]*>/i);
  rules.push(rule("meta_refresh", "2.2.1", !refresh, refresh ? refresh[0].slice(0, 160) : null, refresh ? "meta refresh present" : "no meta refresh"));

  const tables = findAll(src, /<table\b[\s\S]*?<\/table>/i);
  const tablesMissingTh = tables.filter((t) => /<td\b/i.test(t.match) && !/<th\b/i.test(t.match));
  rules.push(rule("table_headers", "1.3.1", tablesMissingTh.length === 0, tablesMissingTh[0] ? snippet(src, tablesMissingTh[0].index) : null, tablesMissingTh.length ? tablesMissingTh.length + " data tables without th" : "tables have headers or no data tables"));

  const skipLink = /<a\b[^>]*href\s*=\s*["']#[^"']+["'][^>]*>[\s\S]{0,80}(skip|jump)\b/i.test(src) || /<a\b[^>]*(skip)[^>]*href\s*=\s*["']#/i.test(src);
  rules.push(rule("skip_link", "2.4.1", skipLink, skipLink ? "skip link found" : null, skipLink ? "skip link present" : "no skip link to main content"));

  const main = /<main\b/i.test(src) || /role\s*=\s*["']main["']/i.test(src);
  rules.push(rule("main_landmark", "1.3.1", main, main ? "main landmark found" : null, main ? "main landmark present" : "no main landmark"));

  const failed = rules.filter((r) => r.status === "fail").length;
  const score = Math.max(0, Math.round(((rules.length - failed) / rules.length) * 100));
  const verdict = failed === 0 ? "pass" : failed <= 3 ? "review" : "fail";
  return { rules, failed, score, verdict, title: title || null, lang: lang || null };
}

export const wcagPageAuditTool = {
  slug: "wcag-page-audit",
  path: "/api/x402/wcag-page-audit",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno WCAG Page Audit",
  tags: ["wcag", "accessibility", "a11y", "html", "compliance", "audit"],
  description:
    "Static WCAG 2.2 A/AA audit of one public HTML page (max 4 MB, SSRF-guarded). Checks 16 rules: lang, title, image alt, form labels, link and button names, iframe titles, duplicate ids, headings, zoom, tabindex, autoplay, meta refresh, table headers, skip link, main landmark. Returns evidence, SHA-256, 0-100 score, pass/review/fail. $0.03 USDC. Not charged if fetch fails or the body is not HTML.",
  params: { url: { description: "Public http(s) URL of one HTML page", pattern: "^https?://" } },
  required: ["url"],
  exampleQuery: { url: "https://example.com/" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      html_sha256: { type: "string" },
      rules: { type: "array" },
    },
    required: ["url", "score", "verdict", "html_sha256", "rules"],
  },
  outputExample: {
    url: "https://example.com/",
    final_url: "https://example.com/",
    score: 81,
    verdict: "review",
    html_sha256: "a".repeat(64),
    rules_checked: 16,
    failed: 3,
    rules: [{ id: "page_lang", wcag: "3.1.1", status: "pass", evidence: "<html lang=\"en\">", detail: "html lang=en" }],
  },
  validate: validateHttpsUrl,
  async run({ url }, deps) {
    const page = await fetchPublicHtml(url, deps);
    if (!page.ok) return page;
    const audit = auditWcagHtml(page.html);
    return {
      ok: true,
      result: {
        url,
        final_url: page.final_url,
        http_status: page.http_status,
        content_type: page.content_type,
        bytes: page.bytes,
        html_sha256: crypto.createHash("sha256").update(page.html).digest("hex"),
        title: audit.title,
        lang: audit.lang,
        rules_checked: audit.rules.length,
        failed: audit.failed,
        score: audit.score,
        verdict: audit.verdict,
        rules: audit.rules,
        checked_at: new Date().toISOString(),
        disclaimer: DISCLAIMER,
      },
    };
  },
};
