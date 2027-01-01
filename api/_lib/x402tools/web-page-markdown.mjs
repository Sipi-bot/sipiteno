// Web Page Markdown & Content Intelligence: fetch any public URL -> clean Markdown, metadata, JSON-LD, headings, links.
// Analog of MrScraper ($0.001) & Hugen Content Intelligence ($0.01-$0.02) at $0.001 USDC. SSRF-guarded, fail-closed ($0 charged on errors).
import { assertPublicHttpUrl } from "../ssrf-guard.mjs";
import { UA, UPSTREAM_TIMEOUT_MS } from "./common.mjs";
import { botWall, genericBlockPage } from "./page-read.mjs";
import { classifyContent, noChargeNote, stripHiddenHtml } from "./content-classifier.mjs";

const MAX_BYTES = 1_500_000;

function decodeEntities(s) {
  return String(s || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function getMeta(html, nameOrProp) {
  const esc = nameOrProp.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  const re1 = new RegExp(`<meta[^>]+(?:name|property)=["']${esc}["'][^>]+content=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${esc}["']`, "i");
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]).trim() : null;
}

function extractJsonLd(html) {
  const out = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 5) {
    try {
      const parsed = JSON.parse(m[1].trim());
      out.push(parsed);
    } catch { /* ignore malformed JSON-LD */ }
  }
  return out;
}

function htmlToMarkdown(html, baseUrl) {
  let clean = String(html || "")
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, (form) => stripHiddenHtml(form))
    .replace(/<!--([\s\S]*?)-->/g, "")
    .replace(/<(script|style|noscript|svg|iframe|template|canvas|nav|footer|aside)[^>]*>[\s\S]*?<\/\1>/gi, " ");

  // Convert headings
  clean = clean.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => {
    const txt = stripTags(inner);
    return txt ? `\n\n${"#".repeat(Number(lvl))} ${txt}\n\n` : "";
  });

  // Convert links
  clean = clean.replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const txt = stripTags(inner);
    if (!txt) return "";
    try {
      const abs = new URL(href, baseUrl).toString();
      if (/^https?:/i.test(abs)) return `[${txt}](${abs})`;
    } catch { /* ignore */ }
    return txt;
  });

  // Convert list items & paragraphs & breaks
  clean = clean
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
      const txt = stripTags(inner);
      return txt ? `\n- ${txt}` : "";
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|blockquote|tr|pre)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");

  return decodeEntities(clean)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const webPageMarkdownTool = {
  slug: "web-page-markdown",
  path: "/api/x402/web-page-markdown",
  priceAtomic: 1000,
  priceLabel: "0.001",
  serviceName: "Sipiteno Web Page Markdown & Content Intel",
  tags: ["scraping", "extraction", "markdown", "web", "rag", "content"],
  description:
    "Fetch any public web page and return clean LLM-ready Markdown, plain text stats, title, meta description, canonical, OpenGraph, JSON-LD structured data, headings outline, and internal/external links. SSRF-guarded; 400/424/502 errors fail closed with $0 charged. $0.001 USDC per call.",
  params: {
    url: { description: "Public http:// or https:// URL to fetch and extract.", pattern: "^https?://" },
    max_chars: { description: "Optional max markdown characters to return (500–50000, default 15000).", pattern: "^[0-9]+$" },
    include_links: { description: "Optional: true or false (default true).", enum: ["true", "false"] },
  },
  required: ["url"],
  exampleQuery: { url: "https://example.com" },
  exampleResponse: {
    url: "https://example.com/",
    http_status: 200,
    title: "Example Domain",
    word_count: 28,
    markdown: "# Example Domain\n\nThis domain is for use in illustrative examples...",
  },
  validate(q) {
    const raw = String(q.url || "").trim();
    if (!/^https?:\/\//i.test(raw) || raw.length > 2048) {
      return { ok: false, error: "invalid_url", hint: "Provide a valid public http:// or https:// URL." };
    }
    try {
      const u = new URL(raw);
      if (!u.hostname || u.hostname === "localhost" || /^127\.|^10\.|^192\.168\.|^169\.254\./.test(u.hostname)) {
        return { ok: false, error: "private_url_blocked", hint: "Private or loopback addresses are not allowed." };
      }
    } catch {
      return { ok: false, error: "invalid_url", hint: "Malformed URL." };
    }
    const maxCharsRaw = q.max_chars !== undefined ? Number(q.max_chars) : 15000;
    if (!Number.isFinite(maxCharsRaw) || maxCharsRaw < 500 || maxCharsRaw > 50000) {
      return { ok: false, error: "invalid_max_chars", hint: "max_chars must be between 500 and 50000." };
    }
    const includeLinks = String(q.include_links ?? "true").toLowerCase() !== "false";
    return { ok: true, value: { url: raw, maxChars: Math.floor(maxCharsRaw), includeLinks } };
  },
  async run({ url, maxChars, includeLinks }, ctx = {}) {
    const fetchImpl = typeof ctx === "function" ? ctx : (ctx && typeof ctx.fetch === "function" ? ctx.fetch : fetch);
    const lookup = (ctx && typeof ctx === "object" && ctx.lookup) ? ctx.lookup : undefined;
    const t0 = Date.now();
    let current;
    try {
      current = await assertPublicHttpUrl(url, lookup);
    } catch (e) {
      return { ok: false, status: 400, error: "ssrf_blocked", detail: e.message || "Blocked private target." };
    }

    let res;
    const redirectChain = [current];
    try {
      const fetchStartedAt = Date.now();
      for (let hop = 0; ; hop++) {
        const hopBudget = UPSTREAM_TIMEOUT_MS * 2 - (Date.now() - fetchStartedAt);
        if (hopBudget <= 0) throw new Error("upstream_timeout");
        res = await fetchImpl(current, {
          method: "GET",
          headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1" },
          signal: AbortSignal.timeout(Math.min(UPSTREAM_TIMEOUT_MS, hopBudget)),
          redirect: "manual",
        });
        if (res.status >= 300 && res.status < 400 && res.headers.get("location") && hop < 4) {
          const next = new URL(res.headers.get("location"), current).toString();
          current = await assertPublicHttpUrl(next, lookup);
          redirectChain.push(current);
          try { res.body?.cancel(); } catch { /* ignore */ }
          continue;
        }
        break;
      }
    } catch (e) {
      return { ok: false, status: 502, error: "fetch_failed", detail: e.message || "Upstream fetch failed; $0 charged." };
    }

    if (!res || res.status < 200 || res.status >= 300) {
      return { ok: false, status: 424, error: "upstream_http_error", detail: `Upstream returned HTTP ${res?.status || 0}; $0 charged.` };
    }

    const contentType = String(res.headers.get("content-type") || "").toLowerCase();
    if (contentType && !/(text\/|application\/xhtml|application\/xml|application\/json)/.test(contentType)) {
      return { ok: false, status: 424, error: "unsupported_content_type", detail: `Unsupported content-type: ${contentType}; $0 charged.` };
    }

    const rawText = (await res.text()).slice(0, MAX_BYTES);
    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripTags(titleMatch[1]) : null;
    const langMatch = rawText.match(/<html[^>]+lang=["']([^"']+)["']/i);
    const canonicalMatch = rawText.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);

    const headings = [];
    const hRe = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;
    let hm;
    while ((hm = hRe.exec(rawText)) && headings.length < 30) {
      const text = stripTags(hm[2]);
      if (text) headings.push({ level: Number(hm[1]), text: text.slice(0, 200) });
    }

    const internalLinks = new Set();
    const externalLinks = new Set();
    if (includeLinks) {
      const baseHost = new URL(current).hostname.toLowerCase();
      const aRe = /<a[^>]+href=["']([^"']+)["']/gi;
      let am;
      while ((am = aRe.exec(rawText)) && (internalLinks.size < 50 || externalLinks.size < 50)) {
        try {
          const abs = new URL(am[1], current);
          if (abs.protocol !== "http:" && abs.protocol !== "https:") continue;
          const cleanUrl = abs.toString();
          if (abs.hostname.toLowerCase() === baseHost) {
            if (internalLinks.size < 50) internalLinks.add(cleanUrl);
          } else if (externalLinks.size < 50) {
            externalLinks.add(cleanUrl);
          }
        } catch { /* ignore */ }
      }
    }

    const isHtml = !contentType.includes("text/plain") && !contentType.includes("application/json");
    if (isHtml || contentType.includes("text/plain")) {
      // HTTP 200 pages that merely mention CAPTCHA (articles, contact forms with a
      // reCAPTCHA script) are judged by classifyContent on visible text instead.
      // HTTP 200 CAPTCHA mentions and the passive Cloudflare jsd script are judged by
    // classifyContent; only cf-mitigated, cf-chl or _cf_chl_opt mark an active challenge.
    const wall = botWall(res.status, rawText, res.headers).filter((w) => !(w === "cloudflare_challenge" && res.status < 400 && !/challenge/i.test(String(res.headers.get("cf-mitigated") || "")) && !/cf-chl|_cf_chl_opt|just a moment/i.test(rawText))).filter((w) => !(w === "captcha_or_robot_check" && res.status < 400 && isHtml));
      if (wall.length) return { ok: false, status: 424, error: "bot_wall_or_block_page", note: "the site served a block/challenge page instead of content, so no payment was taken", details: wall };
    }
    const markdownFull = contentType.includes("text/plain") ? rawText.trim() : htmlToMarkdown(rawText, current);
    const bodyMatch = isHtml ? rawText.match(/<body[^>]*>([\s\S]*)<\/body>/i) : null;
    const bodyContent = isHtml
      ? htmlToMarkdown(bodyMatch ? bodyMatch[1] : rawText.replace(/<head[^>]*>[\s\S]*?<\/head>/i, ""), current)
      : markdownFull;
    if (genericBlockPage(bodyContent)) return { ok: false, status: 424, error: "bot_wall_or_block_page", note: "the site served a block page instead of content, so no payment was taken", details: ["waf_block_page"] };
    const verdict = classifyContent({ status: res.status, contentType, raw: rawText, title, text: bodyContent, headers: res.headers });
    if (!verdict.ok) return { ok: false, status: 424, error: verdict.error, note: noChargeNote(verdict), details: [verdict.reason] };
    const truncated = markdownFull.length > maxChars;
    const markdown = truncated ? markdownFull.slice(0, maxChars) : markdownFull;
    const words = markdownFull ? markdownFull.split(/\s+/).filter(Boolean).length : 0;

    return {
      ok: true,
      result: {
        url: current,
        http_status: res.status,
        content_type: contentType || null,
        redirect_chain: redirectChain,
        title,
        metadata: {
          description: getMeta(rawText, "description") || getMeta(rawText, "og:description"),
          author: getMeta(rawText, "author"),
          canonical: canonicalMatch ? canonicalMatch[1] : null,
          language: langMatch ? langMatch[1] : null,
          og_title: getMeta(rawText, "og:title"),
          og_type: getMeta(rawText, "og:type"),
          og_image: getMeta(rawText, "og:image"),
        },
        json_ld: extractJsonLd(rawText),
        headings,
        links: includeLinks ? { internal: [...internalLinks], external: [...externalLinks] } : undefined,
        word_count: words,
        reading_time_min: Math.max(1, Math.ceil(words / 220)),
        truncated,
        markdown,
        latency_ms: Date.now() - t0,
        fetched_at: new Date().toISOString(),
      },
    };
  },
};
