// apply-seo-static.mjs (SWE, 16 Dec 2026): renders the ONE tool count (paid tool registry,
// scripts/seo-facts.mjs) and the real price range into the static pages that quote a count.
// Idempotent: safe to run on every build.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { toolFacts, pageSlugFor } from "./seo-facts.mjs";

const F = toolFacts();
const N = F.count;
const RANGE = `${F.minPrice} to ${F.maxPrice}`;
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
  .replace(/(<meta name="description" content=")[^"]*(")/, `$1${HOME_DESC}$2`)
  .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${HOME_DESC}$2`)
  .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${HOME_DESC}$2`)
  // no-JS fallback block (appears on every SPA page) carries the same H1 and count
  .replace(/(<section class="enriched-content" data-single-offer="dial-sheet">\s*<h1>)[^<]*(<\/h1>)/, `$1${N} x402 tools for AI agents on Base$2`)
  .replace(/Browse all \d+ x402 tools/, `Browse all ${N} x402 tools`)
  .replace(/(then )\$[\d.]+ to \$[\d.]+( per call in USDC on Base via x402\. No API key)/, `$1${RANGE}$2`));

// /x402-tools hub: count in title/meta/H1, price range, and rows for paid tools that have a
// landing page but were missing from the table.
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
edit("public/x402-tools.html", (s) => {
  s = s.replace(/Every x402 seller tool, one page: \d+ tools/, `Every x402 seller tool, one page: ${N} tools`)
    .replace(/All \d+ x402 seller tools/g, `All ${N} x402 seller tools`)
    .replace(/(seller tool catalog: )\d+( deterministic)/, `$1${N}$2`)
    .replace(/Every tool: free preview, then \$0\.002 USDC per paid call on Base\./, `Every tool: free preview, then ${RANGE} USDC per paid call on Base.`)
    .replace(/(unit economics\. )\$0\.002 USDC per call on Base\./, `$1${RANGE} USDC per call on Base.`)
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
  .replace(/(\d+) x402 tools for AI agents, \$0\.002 USDC per call/, `${N} x402 tools for AI agents, ${RANGE} USDC per call`)
  .replace(/AI agents pay \$0\.002 USDC per call on Base/, `AI agents pay ${RANGE} USDC per call on Base`)
  .replace(/(<p class="sub">)\d+( pay-per-use tools)/, `$1${N}$2`)
  .replace(/<span class="badge">\$0\.002 USDC per call<\/span>/, `<span class="badge">${RANGE} USDC per call</span>`));

edit("public/intel-feed.html", (s) => s.replace(/<a href="\/x402-tools">all \d+ tools<\/a>/, `<a href="/x402-tools">all ${N} tools</a>`));

edit("public/x402-catalog.html", (s) => s.replace(/receives a 402 challenge with the \$0\.002 USDC price/g, `receives a 402 challenge with the price (${RANGE} USDC per call)`));

// /connect and /x402-mcp-server (added/refreshed by 252ca67c9): keep their tool count on the computed count.
for (const file of ["public/connect.html", "public/x402-mcp-server.html"]) {
  edit(file, (s) => s
    .replace(/\b\d{2,4}(?= (?:paid )?(?:x402 )?(?:API )?tools\b)/g, String(N))
    .replace(/\b\d{2,4}(?= Tools Your AI Agent)/g, String(N))
    .replace(/\b\d{2,4}(?= paid tools for your AI agent)/g, String(N)));
}
// "Prices start at $0.002" is below the real minimum ($0.001, x402-pii-redact): use the computed minimum.
edit("public/x402-mcp-server.html", (s) => s
  .replace(/Prices start at \$[\d.]+\./, `Prices start at ${F.minPrice}.`)
  .replace(/tools priced per call from \$[\d.]+ USDC/, `tools priced per call from ${F.minPrice} USDC`));

console.log(`apply-seo-static: count ${N}, range ${RANGE}`);
for (const l of log) console.log("  " + l);
