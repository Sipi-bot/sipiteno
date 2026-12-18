// Free storefront AI-buyability check - inbound funnel for the $19 x402 Listing Kit.
// Scans a live storefront for the 4 machine signals AI shopping agents need
// (CloudWalk JIM.com opened thousands of small shops to agent orders by publishing
// these by default; shops without them lose every agent-initiated order).
// Free here (browser-facing). Agents pay $0.002 for the deterministic verdict via
// /api/x402/x402-storefront-buyable-audit.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const AI_BOTS = ["GPTBot", "ClaudeBot", "Claude-Web", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "CCBot", "Bytespider", "Amazonbot", "Applebot-Extended", "Meta-ExternalAgent", "cohere-ai"];
const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 400000;
const MAX_TXT_BYTES = 120000;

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
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null; // no bare IPs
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
      headers: { "User-Agent": "Mozilla/5.0 (compatible; StorefrontBuyableCheck/1.0; +https://sipiteno.com/storefront-check)" },
    });
    const reader = res.body?.getReader();
    if (!reader) return { status: res.status, text: "" };
    let text = "";
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      text += new TextDecoder("utf-8", { fatal: false }).decode(value);
    }
    try { await reader.cancel(); } catch {}
    return { status: res.status, text, finalUrl: res.url };
  } catch {
    return { status: 0, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

function checkRobots(text) {
  if (!text) return { pass: false, blocked: [], note: "robots.txt unreachable - AI crawlers have no explicit permission" };
  const lines = text.split("\n").map((l) => l.trim());
  const blocked = [];
  for (const bot of AI_BOTS) {
    let inBlock = false;
    for (const line of lines) {
      if (/^user-agent:/i.test(line)) inBlock = line.slice(11).trim().toLowerCase() === bot.toLowerCase();
      else if (/^disallow:/i.test(line) && inBlock && line.slice(9).trim() === "/") { blocked.push(bot); break; }
    }
  }
  return {
    pass: blocked.length === 0,
    blocked,
    note: blocked.length === 0
      ? "robots.txt does not block major AI crawlers - agents can fetch the catalog"
      : `robots.txt blocks: ${blocked.join(", ")} - these agents are told to stay away`,
  };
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

  const [home, llms, robots] = await Promise.all([
    fetchUrl(`https://${domain}/`, MAX_HTML_BYTES),
    fetchUrl(`https://${domain}/llms.txt`, MAX_TXT_BYTES),
    fetchUrl(`https://${domain}/robots.txt`, MAX_TXT_BYTES),
  ]);

  const reachable = home.status >= 200 && home.status < 400 && home.text.length > 50;
  if (!reachable) {
    return res.status(200).json({
      domain,
      reachable: false,
      verdict: "unreachable",
      note: `https://${domain}/ did not return a usable page (status ${home.status || "network error"}) - shopping agents cannot see the store at all`,
      action: "fix hosting/DNS first, then re-run this check",
      paid_endpoint: "/api/x402/x402-storefront-buyable-audit",
    });
  }

  const types = extractJsonLdTypes(home.text);
  const hasProduct = types.some((t) => /product|offer/i.test(t));
  const hasBusiness = types.some((t) => /localbusiness|organization|store/i.test(t));
  const llmsOk = llms.status >= 200 && llms.status < 400 && llms.text.trim().length > 20;
  const robotsCheck = checkRobots(robots.text);

  const checks = [
    { check: "machine_discovery", pass: llmsOk, note: llmsOk ? "llms.txt present - agents can discover what the store sells" : "no llms.txt - agents must scrape HTML and guess" },
    { check: "machine_catalog", pass: hasProduct, note: hasProduct ? "Product/Offer structured data found on the homepage - agents can quote prices" : "no Product/Offer structured data found - agents cannot reliably quote prices" },
    { check: "structured_business_data", pass: hasBusiness, note: hasBusiness ? "business structured data present - the store can appear in agent directories and answer engines" : "no business structured data - invisible to agent directories" },
    { check: "crawler_access", pass: robotsCheck.pass, note: robotsCheck.note },
  ];
  const passed = checks.filter((c) => c.pass).length;

  let verdict, headline;
  if (passed === 4) { verdict = "agent_buyable"; headline = "Agents can discover, quote and buy from this storefront today."; }
  else if (passed >= 2) { verdict = "partially_buyable"; headline = `Agents may find the store but ${4 - passed} signal${4 - passed > 1 ? "s are" : " is"} missing - orders leak to default-open competitors.`; }
  else { verdict = "agent_invisible"; headline = `Only ${passed}/4 machine signals - shopping agents effectively cannot see this store.`; }

  return res.status(200).json({
    domain,
    reachable: true,
    signals_passed: passed,
    checks,
    verdict,
    headline,
    what_next: passed === 4
      ? "You are agent-buyable. Keep catalog freshness automated and consider listing in agent catalogs - the x402 Listing Kit covers listings and machine discovery for one-person shops."
      : "The x402 Listing Kit walks a one-person shop through all four signals with copy-paste files - no engineers needed.",
    kit_url: "https://buy.stripe.com/28E14m5cLdVKeMS8E00x21z",
    paid_endpoint: "/api/x402/x402-storefront-buyable-audit",
  });
}
