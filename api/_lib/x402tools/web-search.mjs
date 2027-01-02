// Web Search: clean web results for agents that need links. Primary backend:
// Brave Search API (plan with $5/mo free credits); fallback: DuckDuckGo public
// HTML parsed deterministically. Nothing stored. Charged only when the search
// backend answers. Free preview via the generic <tool>-preview.
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

function decodeUddg(href) {
  let u = String(href || "");
  if (!u) return null;
  try {
    const m = u.match(/[?&]uddg=([^&]+)/);
    if (m) u = decodeURIComponent(m[1]);
  } catch { return null; }
  if (u.startsWith("//")) u = "https:" + u;
  return /^https?:\/\//.test(u) ? u : null;
}

export function parseResults(html, max) {
  const out = [];
  const blocks = String(html).split(/class="[^"]*result__body[^"]*"/i).slice(1);
  for (const b of blocks) {
    const titleM = b.match(/class="result__a"[^>]*>([^<]+)<\/a>/i) || b.match(/class="result__a"[^>]*>\s*[^<]*<[^>]*>([^<]+)/i);
    const hrefM = b.match(/class="result__a"[^>]*href="([^"]+)"/i);
    const snipM = b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|span|p)>/i);
    if (!titleM || !hrefM) continue;
    const url = decodeUddg(hrefM[1]);
    if (!url) continue;
    out.push({
      title: titleM[1].replace(/<[^>]+>/g, "").trim().slice(0, 120),
      url,
      snippet: snipM ? snipM[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 280) : null,
    });
    if (out.length >= max) break;
  }
  return out;
}

export const webSearchTool = {
  slug: "web-search",
  path: "/api/x402/web-search",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Web Search",
  tags: ["search", "web", "links", "research", "sources"],
  description:
    "Search the open web and get clean JSON results: title, real URL and snippet for each hit. Built on the Brave Search API (independent index, no tracking), with a deterministic DuckDuckGo fallback. Returns up to 20 results per call. $0.01 USDC on Base. Not charged if the search backend cannot be reached.",
  params: { q: { description: "Search query, e.g. x402 protocol spec" }, max: { description: "Optional: 1-20 results, default 10" } },
  required: ["q"],
  exampleQuery: { q: "x402 protocol spec" },
  outputSchema: {
    type: "object",
    properties: { q: { type: "string" }, total: { type: "number" }, results: { type: "array", items: { type: "object", properties: { title: { type: "string" }, url: { type: "string" }, snippet: { type: "string" } } } }, "searched_at": { "type": "string" }, "backend": { "type": "string" } },
    required: ["q", "results"],
  },
  outputExample: { q: "x402 protocol spec", total: 2, results: [{ title: "x402: HTTP payments for AI agents", url: "https://www.x402.org/", snippet: "The x402 standard lets agents pay for APIs over HTTP 402 with USDC." }], searched_at: "2026-12-08T20:00:00.000Z", backend: "brave" },
  validate(q) {
    const query = String(q.q || "").trim().slice(0, 300);
    if (!query) return { ok: false, error: "empty_query", hint: "q=x402+protocol" };
    let max = Math.floor(Number(q.max || 10));
    if (!Number.isFinite(max) || max < 1) max = 10;
    if (max > 20) max = 20;
    return { ok: true, value: { q: query, max } };
  },
  async run({ q, max }, { fetch: fetchImpl }) {
    fetchImpl = fetchImpl || globalThis.fetch;
    // Primary: Brave Search API (free credits plan; key from env).
    const braveKey = process.env.BRAVE_SEARCH_API_KEY || "";
    if (braveKey) {
      try {
        const r = await fetchImpl("https://api.search.brave.com/res/v1/web/search?q=" + encodeURIComponent(q) + "&count=" + Math.min(max, 20), {
          headers: { "Accept": "application/json", "Accept-Encoding": "gzip", "X-Subscription-Token": braveKey },
          signal: AbortSignal.timeout(5000),
        });
        if (r.ok) {
          const data = await r.json();
          const items = Array.isArray(data?.web?.results) ? data.web.results : [];
          const results = items.slice(0, max).map((it) => ({
            title: String(it.title || "").slice(0, 120),
            url: /^https?:\/\//.test(String(it.url || "")) ? it.url : null,
            snippet: String(it.description || "").replace(/<[^>]+>/g, "").trim().slice(0, 280) || null,
          })).filter((it) => it.url);
          if (results.length) return { ok: true, result: { q, total: results.length, results, searched_at: new Date().toISOString(), backend: "brave" } };
        }
      } catch { /* fall through to DuckDuckGo */ }
    }
    // Fallback: DuckDuckGo public HTML.
    let html = null, lastErr = "unreachable";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetchImpl("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q), {
          method: attempt === 0 ? "GET" : "POST",
          headers: { "User-Agent": UA, Accept: "text/html", "Content-Type": "application/x-www-form-urlencoded" },
          body: attempt === 0 ? undefined : "q=" + encodeURIComponent(q),
          signal: AbortSignal.timeout(5000),
        });
        if (r.ok && !String(r.url || "").includes("/blocked")) { html = await r.text(); lastErr = null; break; }
        lastErr = "http_" + r.status;
      } catch (e) { lastErr = String(e.message || e).slice(0, 60); }
    }
    if (!html) return { ok: false, status: 502, error: "search_backend_unreachable", details: lastErr, note: "no payment was taken; please retry" };
    const results = parseResults(html, max);
    if (!results.length) return { ok: false, status: 404, error: "no_search_results", note: "no usable search results were found, so no payment was taken" };
    return { ok: true, result: { q, total: results.length, results, searched_at: new Date().toISOString(), backend: "duckduckgo" } };
  },
};
