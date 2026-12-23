// Free Agent Commerce Protocol Scanner - inbound funnel for the $149 Readiness Audit.
// Scans a live store for the PROTOCOL surfaces agentic shopping depends on:
// UCP discovery (both paths), llms.txt, robots AI-agent policy (assistant vs training nuance),
// Product/Offer structured data, sitemap. Complements storefront-check.mjs (generic 4 signals)
// with the protocol layer (Google UCP checkout GA Dec 2026; WooCommerce onboarding announced).
// Free here (browser-facing). Agents get the deterministic verdict via
// /api/x402/x402-storefront-buyable-audit ($0.05, Base USDC).
const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 400000;
const MAX_TXT_BYTES = 120000;

const ASSISTANT_AGENTS = ["ChatGPT-User", "Claude-User", "OAI-SearchBot", "PerplexityBot"];
const AMBIGUOUS_AGENTS = ["Claude-Web", "Claude-SearchBot", "Amazonbot", "Anthropic-ai"];
const TRAINING_AGENTS = ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Bytespider", "Applebot-Extended", "Meta-ExternalAgent"];

function badRequest(res, message) {
  res.status(400).json({ error: message });
}

// SSRF guard: public hostnames only, no credentials, no IP literals in private space.
function normalizeDomain(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 253) return null;
  let host = raw.trim().toLowerCase();
  host = host.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
  if (host.includes("@") || host.includes(":") || /\s/.test(host)) return null;
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) return null;
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(host)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  if (host.endsWith(".zip") || host.length > 100) return null;
  return host;
}

async function fetchUrl(url, maxBytes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AgentCommerceScan/1.0; +https://sipiteno.com/agent-commerce-check)" },
    });
    const reader = res.body?.getReader();
    if (!reader) return { status: res.status, text: "", contentType: "" };
    let text = "";
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      text += new TextDecoder("utf-8", { fatal: false }).decode(value);
    }
    try { await reader.cancel(); } catch {}
    return { status: res.status, text, contentType: res.headers.get("content-type") || "" };
  } catch {
    return { status: 0, text: "", contentType: "" };
  } finally {
    clearTimeout(timer);
  }
}

function isJsonResponse(r) {
  if ((r.contentType || "").includes("json")) return true;
  const t = (r.text || "").trim();
  return t.startsWith("{") || t.startsWith("[");
}

function checkUcp(ucp, ucpJson) {
  const okUcp = ucp.status >= 200 && ucp.status < 300 && isJsonResponse(ucp);
  const okJson = ucpJson.status >= 200 && ucpJson.status < 300 && isJsonResponse(ucpJson);
  const htmlShell = (r) => r.status >= 200 && r.status < 300 && /<html|<!doctype/i.test(r.text || "");
  if (okUcp && okJson) return { status: "PASS", note: "UCP discovery doc serves on BOTH /.well-known/ucp and /.well-known/ucp.json - every known tool finds it.", evidence: "both paths 200 JSON" };
  if (okUcp || okJson) {
    const live = okUcp ? "/.well-known/ucp" : "/.well-known/ucp.json";
    const dead = okUcp ? "/.well-known/ucp.json" : "/.well-known/ucp";
    const deadR = okUcp ? ucpJson : ucp;
    const deadNote = htmlShell(deadR) ? `${dead} serves an HTML app shell (SPA fallback) - tools checking both paths split their verdict` : `${dead} returns ${deadR.status}`;
    return { status: "WARN", note: `UCP discovery serves on ${live} only. ${deadNote}.`, evidence: `${live} 200 JSON, ${dead} ${deadR.status}` };
  }
  const shellUcp = htmlShell(ucp) || htmlShell(ucpJson);
  if (shellUcp) return { status: "FAIL", note: "Both UCP paths return an HTML app shell, not a discovery doc - agents see a SPA fallback and leave.", evidence: "HTML shell on both paths" };
  return { status: "FAIL", note: `No UCP discovery doc (/.well-known/ucp: ${ucp.status}, /.well-known/ucp.json: ${ucpJson.status}) - Google UCP surfaces have nothing to read.`, evidence: "404/missing on both paths" };
}

function checkRobotsPolicy(text) {
  if (!text) return { status: "WARN", note: "robots.txt unreachable - no explicit policy at all; access is left to crawler defaults.", evidence: "no robots.txt" };
  const lines = text.split("\n").map((l) => l.trim());
  const blocked = (bot) => {
    let inBlock = false;
    for (const line of lines) {
      if (/^user-agent:/i.test(line)) inBlock = line.slice(11).trim().toLowerCase() === bot.toLowerCase();
      else if (/^disallow:/i.test(line) && inBlock && line.slice(9).trim() === "/") return true;
    }
    return false;
  };
  const blockedAssistants = ASSISTANT_AGENTS.filter(blocked);
  const blockedAmbiguous = AMBIGUOUS_AGENTS.filter(blocked);
  const blockedTraining = TRAINING_AGENTS.filter(blocked);
  if (blockedAssistants.length > 0) {
    return { status: "FAIL", note: `robots.txt blocks assistant agents that browse FOR the shopper: ${blockedAssistants.join(", ")}. These are the agents that buy - blocking them cuts the store out of agent shopping.`, evidence: `Disallow: / on ${blockedAssistants.join(", ")}` };
  }
  if (blockedAmbiguous.length > 0) {
    return { status: "WARN", note: `robots.txt blocks legacy or ambiguous agents (${blockedAmbiguous.join(", ")}). The current shopper-assistant agents are allowed; check whether the legacy block is deliberate policy or an old template.`, evidence: `Disallow: / on ${blockedAmbiguous.join(", ")}` };
  }
  if (blockedTraining.length > 0) {
    return { status: "PASS", note: `Assistant agents (ChatGPT-User, Claude-User, OAI-SearchBot, PerplexityBot) are allowed; only training crawlers are blocked (${blockedTraining.join(", ")}) - a deliberate, agent-friendly policy.`, evidence: `training-only blocks: ${blockedTraining.join(", ")}` };
  }
  return { status: "PASS", note: "robots.txt places no sitewide blocks on the major AI agents - all shopping agents can fetch the store.", evidence: "no AI-agent Disallow: / blocks" };
}

function extractJsonLdTypes(html) {
  const types = [];
  const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of arr) {
        const t = node && node["@type"];
        if (typeof t === "string") types.push(t);
        else if (Array.isArray(t)) types.push(...t.filter((x) => typeof x === "string"));
      }
    } catch { /* malformed JSON-LD is common; ignore */ }
  }
  return types;
}

export default async function handler(req, res) {
  const url = new URL(req.url, "https://sipiteno.com");
  const domain = normalizeDomain(url.searchParams.get("domain") || "");
  if (!domain) return badRequest(res, "send domain= as a public domain, e.g. domain=acmeflowers.com");

  const [home, llms, robots, ucp, ucpJson, sitemap] = await Promise.all([
    fetchUrl(`https://${domain}/`, MAX_HTML_BYTES),
    fetchUrl(`https://${domain}/llms.txt`, MAX_TXT_BYTES),
    fetchUrl(`https://${domain}/robots.txt`, MAX_TXT_BYTES),
    fetchUrl(`https://${domain}/.well-known/ucp`, MAX_TXT_BYTES),
    fetchUrl(`https://${domain}/.well-known/ucp.json`, MAX_TXT_BYTES),
    fetchUrl(`https://${domain}/sitemap.xml`, MAX_TXT_BYTES),
  ]);

  const reachable = home.status >= 200 && home.status < 400 && home.text.length > 50;
  if (!reachable) {
    return res.status(200).json({
      domain,
      reachable: false,
      verdict: "unreachable",
      headline: `https://${domain}/ did not return a usable page (status ${home.status || "network error"}) - no agent can even start.`,
      action: "fix hosting/DNS first, then re-run this scan",
    });
  }

  const types = extractJsonLdTypes(home.text);
  const hasProduct = types.some((t) => /product|offer/i.test(t));
  const llmsOk = llms.status >= 200 && llms.status < 300 && llms.text.trim().length > 20;
  const sitemapOk = sitemap.status >= 200 && sitemap.status < 300 && /<urlset|<sitemapindex/i.test(sitemap.text || "");
  const ucpCheck = checkUcp(ucp, ucpJson);
  const robotsCheck = checkRobotsPolicy(robots.text);

  const checks = [
    { check: "ucp_discovery", ...ucpCheck, why: "Google UCP checkout (AI Mode, Gemini, YouTube Ads) reads the merchant's UCP discovery doc first." },
    { check: "ai_agent_robots_policy", ...robotsCheck, why: "Assistant agents browse on the shopper's behalf; blocking them = no agent orders." },
    { check: "product_price_data", status: hasProduct ? "PASS" : "FAIL", note: hasProduct ? "Product/Offer structured data on the homepage - agents can quote prices." : "No Product/Offer structured data found on the homepage - agents cannot reliably quote prices.", why: "An agent needs a machine-readable price before it can buy." },
    { check: "machine_discovery", status: llmsOk ? "PASS" : "WARN", note: llmsOk ? "llms.txt present - agents can discover what the store sells." : "No llms.txt - agents must scrape HTML and guess.", why: "Discovery docs are how agent frameworks map a store." },
    { check: "sitemap", status: sitemapOk ? "PASS" : "WARN", note: sitemapOk ? "sitemap.xml reachable and valid." : `sitemap.xml missing or invalid (status ${sitemap.status}).`, why: "Sitemaps still anchor catalog crawls for agent indexers." },
  ];

  const passes = checks.filter((c) => c.status === "PASS").length;
  const warns = checks.filter((c) => c.status === "WARN").length;
  const score = Math.round((passes / checks.length) * 100);

  let verdict, headline;
  if (passes === checks.length) { verdict = "protocol_ready"; headline = "Every protocol surface an agent shopping stack reads is in place. Keep it monitored - drift is silent."; }
  else if (passes >= 3 && warns > 0) { verdict = "mostly_ready"; headline = `${passes}/${checks.length} protocol checks pass, ${warns} warning${warns > 1 ? "s" : ""}. Fixable in hours, and each gap quietly drops agent orders.`; }
  else { verdict = "not_ready"; headline = `${passes}/${checks.length} protocol checks pass. Google's UCP surfaces cannot see this store as buyable today.`; }

  return res.status(200).json({
    domain,
    reachable: true,
    score,
    verdict,
    headline,
    checks,
    checked_at: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    what_next: verdict === "protocol_ready"
      ? "You are protocol-ready. The remaining risk is drift: discovery docs 404 silently, robots rules change, feeds diverge from page prices. Weekly monitoring from $99/mo keeps the score honest."
      : "A full Readiness Audit ($149 founding) scores all 10 merchant-readiness checks with evidence per finding (URL, timestamp, capture) and a fix list your developer can ship. Or start with the free scan above.",
    audit: "sales@sipiteno.com",
    kit_url: "https://buy.stripe.com/28E14m5cLdVKeMS8E00x21z",
  });
}
