// Live GEO & AI-Search Visibility Audit (Sight AI / AthenaHQ / Profound agentic analog).
// Checks live homepage HTML, /robots.txt (9 AI crawlers), /llms.txt, /sitemap.xml,
// Schema.org JSON-LD types, canonical, OpenGraph, and citation-readiness signals. Fail-closed.

const PRIVATE_HOST_RE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|::1|\[::1\]|169\.254\.)/i;

const AI_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-Web",
  "PerplexityBot",
  "Google-Extended",
  "CCBot",
  "Applebot-Extended",
  "Bytespider",
];

function normalizeTarget(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname || !u.hostname.includes(".") || PRIVATE_HOST_RE.test(u.hostname)) return null;
  return u;
}

export function parseRobotsForAiBots(robotsText) {
  const stanzas = [];
  let current = { agents: [], allow: [], disallow: [] };
  for (const rawLine of String(robotsText || "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      if (current.agents.length) {
        stanzas.push(current);
        current = { agents: [], allow: [], disallow: [] };
      }
      continue;
    }
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (current.allow.length || current.disallow.length) {
        stanzas.push(current);
        current = { agents: [], allow: [], disallow: [] };
      }
      current.agents.push(val.toLowerCase());
    } else if (key === "allow") current.allow.push(val);
    else if (key === "disallow") current.disallow.push(val);
  }
  if (current.agents.length) stanzas.push(current);

  const evalRules = (rules) => {
    const blocksRoot = rules.disallow.some((d) => d === "/" || d === "/*");
    const allowsRoot = rules.allow.some((a) => a === "/" || a === "/*");
    if (blocksRoot && !allowsRoot) return "blocked";
    if (allowsRoot) return "explicitly_allowed";
    return "allowed";
  };

  const wildcard = stanzas.find((s) => s.agents.includes("*"));
  const matrix = {};
  for (const bot of AI_BOTS) {
    const low = bot.toLowerCase();
    const specific = stanzas.find((s) => s.agents.includes(low));
    if (specific) {
      const st = evalRules(specific);
      matrix[bot] = st === "blocked" ? "blocked" : "allowed";
    } else if (wildcard) {
      const st = evalRules(wildcard);
      matrix[bot] = st === "blocked" ? "blocked_by_wildcard" : "default_allowed";
    } else {
      matrix[bot] = "default_allowed";
    }
  }
  return matrix;
}

function extractJsonLdTypes(html) {
  const types = new Set();
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const visit = (node) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) { node.forEach(visit); return; }
        if (typeof node["@type"] === "string") types.add(node["@type"]);
        else if (Array.isArray(node["@type"])) node["@type"].forEach((t) => typeof t === "string" && types.add(t));
        if (Array.isArray(node["@graph"])) node["@graph"].forEach(visit);
      };
      visit(parsed);
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  return Array.from(types);
}

async function fetchText(url, fetchImpl, timeoutMs = 5000) {
  try {
    const r = await fetchImpl(url, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; SipitenoGeoAudit/1.0; +https://sipiteno.com)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await r.text().catch(() => "");
    return { ok: r.ok, status: r.status, contentType: (r.headers.get("content-type") || "").toLowerCase(), text, url: r.url || url };
  } catch (err) {
    return { ok: false, status: null, contentType: "", text: "", error: String(err?.message || err) };
  }
}

export const geoAiVisibilityAuditTool = {
  slug: "geo-ai-visibility-audit",
  path: "/api/x402/geo-ai-visibility-audit",
  priceAtomic: 15000,
  priceLabel: "0.015",
  serviceName: "Sipiteno GEO & AI-Search Visibility Audit",
  tags: ["geo", "seo", "ai-visibility", "llms-txt", "robots-txt", "schema", "marketing-agents"],
  description:
    "Use when an SEO, GEO, marketing, or growth agent needs to audit how visible and citable a website is to AI search engines (ChatGPT, Claude, Perplexity, Google AI Overviews). Checks live robots.txt rules for 9 AI crawlers, llms.txt presence, Schema.org JSON-LD types, sitemap.xml, canonical/OpenGraph/meta signals, and returns a 0-100 score plus concrete fixes. Replaces $295-$500/mo GEO SaaS tools. $0.015 USDC on Base. Free preview at /api/x402/geo-ai-visibility-audit-preview.",
  params: {
    url: { description: "Target website URL or domain (e.g. https://sipiteno.com)" },
  },
  required: ["url"],
  exampleQuery: { url: "https://sipiteno.com" },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "number" },
      grade: { type: "string", enum: ["A", "B", "C", "D", "F"] },
      verdict: { type: "string", enum: ["ready", "partial", "blocked"] },
      breakdown: { type: "object" },
      ai_crawlers: { type: "object" },
      llms_txt: { type: "object" },
      structured_data: { type: "object" },
      sitemap: { type: "object" },
      citation_signals: { type: "object" },
      fixes: { type: "array" },
      fetched_at: { type: "string" },
    },
    required: ["url", "score", "grade", "verdict", "ai_crawlers", "fixes"],
  },
  outputExample: {
    url: "https://sipiteno.com/",
    score: 92,
    grade: "A",
    verdict: "ready",
    breakdown: { ai_crawlers: 30, llms_txt: 20, structured_data: 15, sitemap_and_canonical: 15, content_citation_signals: 12 },
    ai_crawlers: { GPTBot: "default_allowed", ClaudeBot: "default_allowed", PerplexityBot: "default_allowed" },
    llms_txt: { present: true, lines: 80, markdown_links: 24 },
    structured_data: { json_ld_types: ["Organization", "WebSite"] },
    sitemap: { present: true, url_count: 120 },
    citation_signals: { has_title: true, has_meta_description: true, has_canonical: true, has_h1: true, has_og_tags: true },
    fixes: [],
    fetched_at: "2026-12-31T20:00:00.000Z",
  },
  validate(q) {
    const u = normalizeTarget(q?.url ?? q?.domain ?? "");
    if (!u) return { ok: false, error: "invalid_url", hint: "Provide a public domain or http(s) URL, e.g. url=https://sipiteno.com" };
    return { ok: true, value: { url: u.toString(), origin: u.origin, host: u.hostname.toLowerCase() } };
  },
  async run(v, { fetch: fetchImpl = fetch }) {
    const [page, robots, llms, sitemap] = await Promise.all([
      fetchText(v.url, fetchImpl, 8000),
      fetchText(v.origin + "/robots.txt", fetchImpl, 4000),
      fetchText(v.origin + "/llms.txt", fetchImpl, 4000),
      fetchText(v.origin + "/sitemap.xml", fetchImpl, 4000),
    ]);

    if (!page.ok && page.status === null) {
      return { ok: false, status: 424, error: "target_unreachable", detail: page.error || "failed to fetch homepage" };
    }
    if (page.status >= 500) {
      return { ok: false, status: 424, error: "target_upstream_error", detail: "HTTP " + page.status };
    }

    const html = page.text.slice(0, 250000);
    const robotsPresent = robots.ok && !robots.contentType.includes("text/html");
    const crawlerMatrix = parseRobotsForAiBots(robotsPresent ? robots.text : "");
    const coreSearchBots = ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"];
    const blockedCore = coreSearchBots.filter((b) => crawlerMatrix[b].startsWith("blocked"));
    const crawlerScore = Math.round(((coreSearchBots.length - blockedCore.length) / coreSearchBots.length) * 30);

    const llmsPresent = llms.ok && !llms.contentType.includes("text/html") && llms.text.trim().length > 20;
    const llmsLines = llmsPresent ? llms.text.trim().split(/\r?\n/).length : 0;
    const llmsLinks = llmsPresent ? (llms.text.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) || []).length : 0;
    const llmsScore = llmsPresent ? (llmsLinks >= 3 ? 20 : 14) : 0;

    const jsonLdTypes = extractJsonLdTypes(html);
    const sdScore = jsonLdTypes.length >= 2 ? 20 : jsonLdTypes.length === 1 ? 14 : 0;

    const sitemapPresent = sitemap.ok && /<urlset|<sitemapindex/i.test(sitemap.text);
    const sitemapUrlCount = sitemapPresent ? (sitemap.text.match(/<loc>/gi) || []).length : 0;
    const hasCanonical = /<link[^>]+rel=["']canonical["'][^>]+href=/i.test(html);
    const sitemapCanonicalScore = (sitemapPresent ? 8 : 0) + (hasCanonical ? 7 : 0);

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
    const hasMetaDesc = /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}/i.test(html) || /<meta[^>]+content=["'][^"']{20,}["'][^>]+name=["']description["']/i.test(html);
    const hasH1 = /<h1\b[^>]*>[\s\S]*?<\/h1>/i.test(html);
    const hasOg = /<meta[^>]+property=["']og:title["']/i.test(html);
    const textOnly = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const wordCount = textOnly ? textOnly.split(" ").length : 0;

    let citationScore = 0;
    if (title.length >= 10) citationScore += 3;
    if (hasMetaDesc) citationScore += 3;
    if (hasH1) citationScore += 3;
    if (hasOg) citationScore += 3;
    if (wordCount >= 150) citationScore += 3;

    const score = crawlerScore + llmsScore + sdScore + sitemapCanonicalScore + citationScore;
    const grade = score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : score >= 40 ? "D" : "F";
    const verdict = blockedCore.length >= 3 ? "blocked" : score >= 70 ? "ready" : "partial";

    const fixes = [];
    if (blockedCore.length > 0) fixes.push(`Unblock AI search crawlers in /robots.txt: ${blockedCore.join(", ")}`);
    if (!llmsPresent) fixes.push("Publish /llms.txt with concise product summary, pricing, and canonical markdown links for AI agents.");
    else if (llmsLinks < 3) fixes.push("Add at least 3 canonical markdown links ([Title](https://...)) to /llms.txt.");
    if (jsonLdTypes.length === 0) fixes.push("Add Schema.org JSON-LD (Organization, SoftwareApplication, and FAQPage) so answer engines can extract verified facts.");
    if (!sitemapPresent) fixes.push("Publish a valid XML /sitemap.xml with <urlset> entries.");
    if (!hasCanonical) fixes.push("Add <link rel=\"canonical\" href=\"...\"> on key landing pages.");
    if (!hasMetaDesc) fixes.push("Add a 120-160 char meta description with concrete facts and pricing.");
    if (!hasH1) fixes.push("Include a clear single <h1> stating what the product does and who it is for.");

    return {
      ok: true,
      result: {
        url: page.url || v.url,
        http_status: page.status,
        score,
        grade,
        verdict,
        breakdown: {
          ai_crawlers: crawlerScore,
          llms_txt: llmsScore,
          structured_data: sdScore,
          sitemap_and_canonical: sitemapCanonicalScore,
          content_citation_signals: citationScore,
        },
        ai_crawlers: crawlerMatrix,
        blocked_core_ai_bots: blockedCore,
        llms_txt: { present: llmsPresent, status: llms.status, lines: llmsLines, markdown_links: llmsLinks },
        structured_data: { json_ld_types: jsonLdTypes, count: jsonLdTypes.length },
        sitemap: { present: sitemapPresent, status: sitemap.status, url_count: sitemapUrlCount },
        citation_signals: {
          has_title: title.length >= 10,
          title: title.slice(0, 120) || null,
          has_meta_description: hasMetaDesc,
          has_canonical: hasCanonical,
          has_h1: hasH1,
          has_og_tags: hasOg,
          visible_word_count: wordCount,
        },
        fixes,
        fetched_at: new Date().toISOString(),
      },
    };
  },
};
