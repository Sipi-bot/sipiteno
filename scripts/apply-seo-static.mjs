// apply-seo-static.mjs (SWE, 16 Dec 2026): renders the ONE tool count (paid tool registry,
// scripts/seo-facts.mjs) and the real price range into the static pages that quote a count.
// Idempotent: safe to run on every build.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { toolFacts, pageSlugFor } from "./seo-facts.mjs";

const F = toolFacts();
const N = F.count;
const RANGE = `${F.minPrice} to ${F.maxPrice}`;
// String.replace treats $1 / $& in the replacement as capture refs. Prices like $1.50 must be escaped.
const lit = (s) => String(s).replace(/\$/g, "$$$$");
const log = [];

function edit(file, fn) {
  if (!existsSync(file)) { log.push(`skip missing ${file}`); return; }
  const before = readFileSync(file, "utf8");
  const after = fn(before);
  if (after !== before) { writeFileSync(file, after); log.push(`updated ${file}`); }
}

const HOME_TITLE = `${N} x402 tools for AI agents on Base: pay per call in USDC | Sipiteno`;
const HOME_DESC = `${N} machine-payable tools your AI agent calls without an API key: pre-checks before it pays or signs, SaaS unit economics, crypto and data lookups. From ${RANGE} per call in USDC on Base via x402, free preview on every tool. MCP server: com.sipiteno/agent-prechecks.`;
edit("index.html", (s) => s
  .replace(/<title>[^<]*<\/title>/, `<title>${HOME_TITLE}</title>`)
  .replace(/(<meta name="title" content=")[^"]*(")/, `$1${HOME_TITLE}$2`)
  .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${HOME_TITLE}$2`)
  .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${HOME_TITLE}$2`)
  .replace(/(<meta name="description" content=")[^"]*(")/, `$1${lit(HOME_DESC)}$2`)
  .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${lit(HOME_DESC)}$2`)
  .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${lit(HOME_DESC)}$2`)
  // no-JS fallback block (appears on every SPA page) carries the same H1 and count
  .replace(/(<section class="enriched-content" data-single-offer="dial-sheet">\s*<h1>)[^<]*(<\/h1>)/, `$1${N} x402 tools for AI agents on Base$2`)
  .replace(/Browse all \d+ x402 tools/, `Browse all ${N} x402 tools`)
  .replace(/(then )\$[\d.]+ to \$[\d.]+( per call in USDC on Base via x402\. No API key)/, `$1${lit(RANGE)}$2`));

// /x402-tools hub: count in title/meta/H1, price range, and rows for paid tools that have a
// landing page but were missing from the table.
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const SEO_CATALOG_ROW = (() => {
  const t = F.tools.find((x) => x.slug === "catalog");
  const desc = t ? t.description.replace(/\s+/g, " ").trim() : "";
  const short = desc.length > 110 ? esc(desc.slice(0, 110).replace(/\s+\S*$/, "")) + "&hellip;" : esc(desc);
  return `<tr><td><a href="/x402-catalog">catalog</a></td><td>catalog</td><td>${short}</td></tr>`;
})();
edit("public/x402-tools.html", (s) => {
  s = s.replace(/Every x402 seller tool, one page: \d+ tools/, `Every x402 seller tool, one page: ${N} tools`)
    .replace(/All \d+ x402 seller tools/g, `All ${N} x402 seller tools`)
    .replace(/(seller tool catalog: )\d+( deterministic)/, `$1${N}$2`)
    .replace(/Every tool: free preview, then \$[\d.]+(?: to \$[\d.]+)? USDC per paid call on Base\./, `Every tool: free preview, then ${lit(RANGE)} USDC per paid call on Base.`)
    .replace(/\$[\d.]+ to \$[\d.]+ USDC per call on Base\./, `${lit(RANGE)} USDC per call on Base.`)
    .replace(/(unit economics\. )\$0\.002 USDC per call on Base\./, `$1${lit(RANGE)} USDC per call on Base.`)
  const missing = [];
  for (const t of F.tools) {
    const page = pageSlugFor(t);
    if (!existsSync(`public/x402-tools/${page}/index.html`)) continue;
    if (s.includes(`href="/x402-tools/${page}/"`) || s.includes(`href="/x402-tools/${page}"`)) continue;
    missing.push({ t, page });
  }
  if (missing.length) {
    missing.sort((a, b) => a.page.localeCompare(b.page));
    const rows = missing.map(({ t, page }) => {
      const label = page.replace(/^x402-/, "");
      const desc = t.description.replace(/\s+/g, " ").trim();
      const short = desc.length > 110 ? desc.slice(0, 110).replace(/\s+\S*$/, "") + "&hellip;" : esc(desc);
      const cat = (t.tags || []).find((x) => x !== "x402") || "x402";
      return `<tr><td><a href="/x402-tools/${page}/">${esc(label)}</a></td><td>${esc(cat)}</td><td>${short.includes("&hellip;") ? esc(short.replace("&hellip;", "")) + "&hellip;" : short}</td></tr>`;
    }).join("\n");
    s = s.replace("</tbody></table>", `${rows}\n</tbody></table>`);
  }
  return s;
});

edit("public/x402-catalog.html", (s) => s
  .replace(/X402 Tool Catalog - \d+ paid-per-use APIs/g, `X402 Tool Catalog - ${N} paid-per-use APIs`)
  .replace(/X402 Tool Catalog - \d+ pay-per-call APIs/g, `X402 Tool Catalog - ${N} pay-per-call APIs`)
  .replace(/Browse all \d+ x402 tools/, `Browse all ${N} x402 tools`)
  .replace(/(\d+) x402 tools for AI agents, \$0\.002 USDC per call/, `${N} x402 tools for AI agents, ${lit(RANGE)} USDC per call`)
  .replace(/AI agents pay \$0\.002 USDC per call on Base/, `AI agents pay ${lit(RANGE)} USDC per call on Base`)
  .replace(/(<p class="sub">)\d+( pay-per-use tools)/, `$1${N}$2`)
  .replace(/<span class="badge">\$0\.002 USDC per call<\/span>/, `<span class="badge">${lit(RANGE)} USDC per call</span>`));

edit("public/intel-feed.html", (s) => s.replace(/<a href="\/x402-tools">all \d+ tools<\/a>/, `<a href="/x402-tools">all ${N} tools</a>`));

edit("public/x402-catalog.html", (s) => s.replace(/receives a 402 challenge with the \$0\.002 USDC price/g, `receives a 402 challenge with the price (${lit(RANGE)} USDC per call)`));

// /connect and /x402-mcp-server (added/refreshed by 252ca67c9): keep their tool count on the computed count.
for (const file of ["public/connect.html", "public/x402-mcp-server.html"]) {
  edit(file, (s) => s
    .replace(/\b\d{2,4}(?= (?:paid )?(?:x402 )?(?:API )?tools\b)/g, String(N))
    .replace(/\b\d{2,4}(?= Tools Your AI Agent)/g, String(N))
    .replace(/\b\d{2,4}(?= paid tools for your AI agent)/g, String(N)));
}
// "Prices start at $0.002" is below the real minimum ($0.001, x402-pii-redact): use the computed minimum.
edit("public/x402-mcp-server.html", (s) => s
  .replace(/Prices start at \$[\d.]+\./, `Prices start at ${lit(F.minPrice)}.`)
  .replace(/tools priced per call from \$[\d.]+ USDC/, `tools priced per call from ${lit(F.minPrice)} USDC`));


// QA 16 Dec 2026 (a): the ONE count on every page that quotes a Sipiteno tool/catalog count.
// Definition: paid tools only, including the paid catalog tool GET /api/x402 ($0.005) and Store Check.
const STALE_COUNTS = [
  ["public/accountant/index.html", /Full catalog \(\d+ tools\)/g, `Full catalog (${N} tools)`],
  ["public/agent-api-pricing-benchmarks.html", /per-call prices for \d+\+? agent-ready APIs/g, `per-call prices for ${N} agent-ready APIs`],
  ["public/agent-api-pricing-benchmarks.html", /live catalog \(\d+ paid endpoints,/g, `live catalog (${N} paid endpoints,`],
  ["public/agent-ready-commerce-checklist.html", /Sipiteno runs \d+\+? x402 endpoints/g, `Sipiteno runs ${N} x402 endpoints`],
  ["public/agent-spend-control.html", /operates \d+\+? paid endpoints/g, `operates ${N} paid endpoints`],
  ["public/agent-tool-reputation.html", /\d+ deterministic tools for agent economies/g, `${N} deterministic tools for agent economies`],
  ["public/agentic-commerce-cost-guides.html", /full catalog of \d+\+? paid x402 APIs/g, `full catalog of ${N} paid x402 APIs`],
  ["public/agentic-commerce-standards-checker.html", /full x402 catalog \(\d+ tools\)/g, `full x402 catalog (${N} tools)`],
  ["public/agentic-economy-news-2026-12.html", /browse all \d+\+? paid x402 APIs/g, `browse all ${N} paid x402 APIs`],
  ["public/ai-content-cost-checklist.html", /Sipiteno runs \d+ machine-payable APIs/g, `Sipiteno runs ${N} machine-payable APIs`],
  ["public/churn-sanity-api.html", /(\d+ machine-payable APIs on Base)/g, `${N} machine-payable APIs on Base`],
  ["public/intel-feed.html", /runs \d+ live x402 tools/g, `runs ${N} live x402 tools`],
  ["public/intel-feed.html", /catalog on record \(\d+ tools, \d+ landing pages\)/g, `catalog on record (${N} tools, ${N} landing pages)`],
  ["public/mpp-api-sellers.html", /this site runs on \d+ endpoints/g, `this site runs on ${N} endpoints`],
  ["public/mpp-api-sellers.html", /\d+ machine-payable tools, dual x402/g, `${N} machine-payable tools, dual x402`],
  ["public/position-sizing-api.html", /sipiteno\.com - \d+ shipped tools/g, `sipiteno.com - ${N} shipped tools`],
  ["public/saas-analogs-for-agents.html", /\d+ deterministic tools for agent economies/g, `${N} deterministic tools for agent economies`],
  ["public/shopify-agent-readiness.html", /sipiteno\.com - \d+\+? shipped tools/g, `sipiteno.com - ${N} shipped tools`],
  ["public/state-of-x402-december-2026.html", /a real \d+-tool catalog/g, `a real ${N}-tool catalog`],
  ["public/state-of-x402-december-2026.html", /Sipiteno runs \d+ machine-payable endpoints/g, `Sipiteno runs ${N} machine-payable endpoints`],
  ["public/x402-agent-spending-limits.html", /sipiteno\.com - \d+ shipped tools/g, `sipiteno.com - ${N} shipped tools`],
  ["public/x402-agent-trust-checklist.html", /from \d+ shipped tools/g, `from ${N} shipped tools`],
  ["public/x402-agent-trust-checklist.html", /from \d+ shipped paid tools/g, `from ${N} shipped paid tools`],
  ["public/x402-agent-trust-checklist.html", /sipiteno\.com - \d+ shipped tools/g, `sipiteno.com - ${N} shipped tools`],
  ["public/x402-agent-trust-checklist.html", /catalog of \d+\+? shipped tools/g, `catalog of ${N} shipped tools`],
  ["public/x402-catalog.html", /discover all \d+ tools programmatically/g, `discover all ${N} tools programmatically`],
  ["public/x402-catalog.html", /"numberOfItems":\d+/g, `"numberOfItems":${N}`],
  ["public/x402-mpp-comparison.html", /x402-catalog">\d+ tools<\/a>/g, `x402-catalog">${N} tools</a>`],
  ["public/x402-organic-bar-explained.html", /x402-tools\/">all \d+ tools/g, `x402-tools/">all ${N} tools`],
  ["public/x402-refund-policy.html", /\d+-tool catalog/g, `${N}-tool catalog`],
  ["public/x402-security/index.html", /sipiteno\.com, \d+\+? pay-per-call APIs/g, `sipiteno.com, ${N} pay-per-call APIs`],
  ["public/x402-security/index.html", /catalog distribution \(\d+\+? priced tools/g, `catalog distribution (${N} priced tools`],
  ["public/x402-security/index.html", /\/x402-tools\/">\d+\+? pay-per-call APIs/g, `/x402-tools/">${N} pay-per-call APIs`],
  ["public/x402-seller-safe.html", /Sipiteno runs \d+\+? paid x402 endpoints/g, `Sipiteno runs ${N} paid x402 endpoints`],
  ["public/x402-seller-trust.html", /Sipiteno runs \d+ paid x402 tools/g, `Sipiteno runs ${N} paid x402 tools`],
  ["public/x402-tools.html", /catalog of \d+\+? priced tools/g, `catalog of ${N} priced tools`],
  ["public/x402-tools/x402-price-intel/index.html", /catalog of \d+\+? priced tools/g, `catalog of ${N} priced tools`],
  ["public/x402-tools/x402-price-benchmark/index.html", /catalog distribution \(\d+\+? shipped tools\)/g, `catalog distribution (${N} shipped tools)`],
  ["public/x402-where-to-list.html", /Sipiteno runs \d+\+? paid x402 endpoints/g, `Sipiteno runs ${N} paid x402 endpoints`],
  ["public/xrpl-agent-payments.html", /x402-catalog\.html">\d+ tools<\/a>/g, `x402-catalog.html">${N} tools</a>`],
];
for (const [file, re, rep] of STALE_COUNTS) edit(file, (s) => s.replace(re, rep));

// /x402-tools table = the paid set: drop the free x402-feedback row, add the paid catalog tool
// (GET /api/x402, links to /x402-catalog), point store-check at its clean page, refresh categories.
edit("public/x402-tools.html", (s) => {
  s = s.replace(/<tr><td><a href="\/x402-tools\/x402-feedback\/">[\s\S]*?<\/tr>\n?/, "");
  if (!s.includes('href="/x402-catalog">catalog</a>')) {
    const cat = SEO_CATALOG_ROW;
    s = s.replace("<tbody>", `<tbody>\n${cat}`);
  }
  const rows = [...s.matchAll(/<tr><td><a href="[^"]*">[^<]*<\/a><\/td><td>([^<]*)<\/td>/g)].map((m) => m[1]);
  const counts = new Map();
  for (const c of rows) counts.set(c, (counts.get(c) || 0) + 1);
  const summary = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12)
    .map(([c, n]) => `${c} (${n})`).join(" &middot; ");
  s = s.replace(/(Categories: )[\s\S]*?(<\/p>)/, `$1${summary}$2`);
  return s;
});


// QA delta 16 Dec 2026 (P1-3): remaining stale counts, all set to the computed paid count.
const STALE_COUNTS_2 = [
  ["public/agent-ready-commerce-checklist.html", /We run \d+\+? paid API endpoints/g, `We run ${N} paid API endpoints`],
  ["public/shopify-agent-readiness.html", /\d+\+? paid per-call APIs/g, `${N} paid per-call APIs`],
  ["public/agent.json", /\b\d+ paid API tools/g, `${N} paid API tools`],
  ["public/ai-plugin.json", /\b\d+ paid API tools/g, `${N} paid API tools`],
  ["public/.well-known/agent-card.json", /\b\d+ paid API tools/g, `${N} paid API tools`],
  ["public/.well-known/ai-plugin.json", /\b\d+\+? deterministic machine-payable APIs/g, `${N} deterministic machine-payable APIs`],
  ["public/agent-readiness/index.html", /\b\d+\+?-agent-ready tools/g, `${N}-agent-ready tools`],
  ["public/.well-known/ai-plugin.json", /\b\d+ paid API tools/g, `${N} paid API tools`],
  ["public/openapi.json", /catalog distribution \(\d+\+? shipped tools\)/g, `catalog distribution (${N} shipped tools)`],
  ["public/openapi.json", /catalog of \d+\+? priced tools/g, `catalog of ${N} priced tools`],
  ["public/bedrock-agents-x402.html", /Every endpoint on this site answers like that - \d+ of them/g, `Every endpoint on this site answers like that - ${N} of them`],
  ["public/intel-feed.html", /we hold \d+ listings with it/g, `we hold ${N} listings with it`],
  ["public/intel-feed.html", /We closed ours \(\d+\/\d+ in one morning\)/g, `We closed ours (${N}/${N} in one morning)`],
];
for (const [file, re, rep] of STALE_COUNTS_2) edit(file, (s) => s.replace(re, rep));

// Malformed tool-page dirs /x402-tools/https:/sipiteno.com/api/... (generator bug: the page slug
// was taken from the full endpoint URL). Store Check now lives at /x402-tools/x402-store-check;
// point any remaining link at the clean page, and send the free feedback link to the x402 manifest.
for (const file of ["llms-full.txt", "public/llms-full.txt"]) {
  edit(file, (s) => s
    .replace(/https:\/\/sipiteno\.com\/x402-tools\/https:\/sipiteno\.com\/api\/x402-store-check/g, "https://sipiteno.com/x402-tools/x402-store-check")
    .replace(/https:\/\/sipiteno\.com\/x402-tools\/https:\/sipiteno\.com\/api\/x402-feedback/g, "https://sipiteno.com/.well-known/x402"));
}


// QA delta 16 Dec 2026: stale counts inside tool descriptions copied into the well-known files.
for (const file of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  edit(file, (s) => s
    .replace(/catalog distribution \(\d+\+? shipped tools\)/g, `catalog distribution (${N} shipped tools)`)
    .replace(/catalog of \d+\+? priced tools/g, `catalog of ${N} priced tools`));
}

// Combined SEO + myDATA build (SWE, 16 Dec 2026): counts that the lists above missed, set to the computed count.
const STALE_COUNTS_3 = [
  ["public/connect.html", /the \d+ Sipiteno tools appear/g, `the ${N} Sipiteno tools appear`],
  ["public/accept-ai-payments.html", /every one of its \d+ tools/g, `every one of its ${N} tools`],
  ["public/accept-ai-payments.html", /\d+ live paid tools/g, `${N} live paid tools`],
  ["public/what-is-x402.html", /\d+ paid tools, each with a free preview/g, `${N} paid tools, each with a free preview`],
  ["public/x402-catalog.html", /og:description" content="\d+ x402 tools/g, `og:description" content="${N} x402 tools`],
];
for (const [file, re, rep] of STALE_COUNTS_3) edit(file, (s) => s.replace(re, rep));

console.log(`apply-seo-static: count ${N}, range ${RANGE}`);
for (const l of log) console.log("  " + l);
