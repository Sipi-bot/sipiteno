// Free AI Discovery Check - fourth inbound funnel.
// Sites that want AI agents and chatbots to cite or buy from them need
// machine-readable discovery surfaces: /llms.txt, robots.txt rules that let
// AI crawlers in, and a homepage link pointing at llms.txt. This grades the
// 4 signals an AI crawler looks for. Free here (browser-facing); agents get
// the deterministic verdict via the paid catalog endpoints.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const FETCH_TIMEOUT_MS = 6000;
const MAX_TXT_BYTES = 60000;

function badRequest(res, message) {
  res.status(400).json({ error: message });
}

// SSRF guard: public http(s) URLs only - no credentials, no private hosts.
function normalizeTarget(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 300) return null;
  let url = raw.trim();
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password || parsed.port || parsed.search) return null;
  const host = parsed.hostname.toLowerCase();
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) return null;
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(host)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  // Keep only scheme + host: llms.txt and robots.txt live at the site root.
  return parsed.origin;
}

async function fetchUrl(url, ua) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": ua || "Mozilla/5.0 (compatible; AIDiscoveryCheck/1.0; +https://sipiteno.com/ai-discovery-check)" },
    });
    const reader = res.body?.getReader();
    let text = "";
    if (reader) {
      let total = 0;
      while (total < MAX_TXT_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        text += new TextDecoder("utf-8", { fatal: false }).decode(value);
      }
      try { await reader.cancel(); } catch {}
    }
    return { status: res.status, text, headers: res.headers };
  } catch {
    return { status: 0, text: "", headers: new Headers() };
  } finally {
    clearTimeout(timer);
  }
}

// llms.txt validity per the proposed spec: starts with an H1 title, then an
// optional blockquote, then sections with markdown links.
function gradeLlmsTxt(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const hasTitle = /^#\s+\S/.test(lines[0] || "");
  const mdLinks = text.match(/\[[^\]]+\]\((https?:\/\/[^)]+)\)/g) || [];
  const hasLinks = mdLinks.length >= 3;
  const bullets = lines.filter((l) => /^[-*]\s+\[/.test(l.trim())).length;
  return { hasTitle, hasLinks, linkCount: mdLinks.length, bullets, valid: hasTitle && hasLinks };
}

// robots.txt AI-crawler rules: explicit disallow for a known AI agent name.
function gradeRobots(text) {
  const bots = ["GPTBot", "ClaudeBot", "Claude-Web", "anthropic-ai", "PerplexityBot", "Google-Extended", "CCBot", "Bytespider", "Amazonbot"];
  const blocked = [];
  const allowedExplicit = [];
  const groups = text.split(/(?=User-agent:)/i);
  for (const g of groups) {
    const uaMatch = g.match(/User-agent:\s*(.+)/i);
    if (!uaMatch) continue;
    const ua = uaMatch[1].trim();
    const isAll = ua === "*";
    for (const bot of bots) {
      if (ua.toLowerCase() === bot.toLowerCase()) {
        if (/Disallow:\s*\/\s*$/im.test(g.replace(/\r/g, ""))) blocked.push(bot);
        else allowedExplicit.push(bot);
      }
    }
    if (isAll && /Disallow:\s*\/\s*$/im.test(g.replace(/\r/g, ""))) blocked.push("*");
  }
  return { blocked, allowedExplicit };
}

const AI_UA = "Mozilla/5.0 (compatible; GPTBot/1.2; +https://sipiteno.com/ai-discovery-check)";

export default async function handler(req, res) {
  const url = new URL(req.url, "https://sipiteno.com");
  const target = normalizeTarget(url.searchParams.get("url") || "");
  if (!target) return badRequest(res, "send url= as a public site, e.g. url=https://acme.dev");

  const [llms, robots, home] = await Promise.all([
    fetchUrl(target + "/llms.txt", AI_UA),
    fetchUrl(target + "/robots.txt", AI_UA),
    fetchUrl(target + "/", AI_UA),
  ]);

  const present = llms.status === 200 && llms.text.trim().length > 20;
  const graded = present ? gradeLlmsTxt(llms.text) : { hasTitle: false, hasLinks: false, linkCount: 0, bullets: 0, valid: false };
  const robotsGraded = robots.status === 200 ? gradeRobots(robots.text) : null;
  const robotsOk = robots.status === 200 && robotsGraded.blocked.length === 0;
  const homeHtml = home.text.toLowerCase();
  const linked = home.status === 200 && (homeHtml.includes('href="/llms.txt') || homeHtml.includes("llms.txt"));

  const checks = [
    { check: "llms_txt_present", pass: present, note: present
      ? "/llms.txt answers 200 with content - AI crawlers have a discovery file"
      : `/llms.txt answered HTTP ${llms.status === 0 ? "nothing (unreachable)" : llms.status} - AI answer engines have no structured site summary to read` },
    { check: "llms_txt_valid", pass: graded.valid, note: graded.valid
      ? `llms.txt has an H1 title and ${graded.linkCount} markdown links - it parses as a discovery document`
      : present ? `llms.txt exists but is not usable: ${graded.hasTitle ? "no" : "missing H1 title"}, only ${graded.linkCount} markdown link${graded.linkCount === 1 ? "" : "s"} (need 3+)`
        : "no llms.txt to grade - write one with an H1 title and markdown links per page" },
    { check: "ai_crawlers_allowed", pass: robotsOk, note: robotsOk
      ? "robots.txt has no blanket AI-crawler block"
      : robots.status !== 200 ? `robots.txt answered HTTP ${robots.status === 0 ? "nothing" : robots.status} - default is open, but publish one to be explicit`
        : `robots.txt blocks AI crawlers: ${robotsGraded.blocked.join(", ")} - answer engines cannot cite or link the site` },
    { check: "homepage_links_llms", pass: linked, note: linked
      ? "homepage references llms.txt - crawlers find it without guessing"
      : "homepage never mentions llms.txt - most crawlers will not try the path unprompted" },
  ];
  const passed = checks.filter((c) => c.pass).length;

  let verdict, headline;
  if (present && graded.valid && robotsOk) {
    verdict = "ai_ready";
    headline = "AI answer engines can discover, parse and cite this site today.";
  } else if (passed >= 2) {
    verdict = "partial_discovery";
    headline = `${passed}/4 discovery signals present - AI engines may cite fragments but miss the structured summary.`;
  } else {
    verdict = "invisible_to_ai";
    headline = "AI answer engines have almost nothing to read here - they will cite competitors instead.";
  }

  return res.status(200).json({
    target,
    signals_passed: passed,
    checks,
    verdict,
    headline,
    what_next: verdict === "ai_ready"
      ? "Discovery surface is ready. Keep llms.txt updated when pages move - stale links train engines to distrust the file."
      : "The x402 Listing Kit ships the discovery checklist next to the payment envelope snippets: llms.txt template, robots.txt AI rules and the listing steps that put your endpoint where agents search.",
    kit_url: "https://buy.stripe.com/28E14m5cLdVKeMS8E00x21z",
  });
}
