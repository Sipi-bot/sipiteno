// Regenerate /public/x402-catalog.html from the live x402 registry so the
// crawlable catalog page can never go stale again.
import fs from "fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const H = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wk = JSON.parse(fs.readFileSync(H + "/public/.well-known/x402", "utf8"));
const old = fs.readFileSync(H + "/public/x402-catalog.html", "utf8");
const style = old.match(/<style>[\s\S]*?<\/style>/)[0];
const tools = wk.resources
  .filter(r => (r.url.includes("/api/x402/") || r.url.endsWith("/api/x402-store-check")) && !r.url.endsWith("-preview"))
  .map(r => r.url.endsWith("/api/x402-store-check") ? "x402-store-check" : r.url.split("/api/x402/")[1])
  .sort();
const n = tools.length;
const links = tools.map(s =>
  `<a class="tool" href="/api/x402/${s}-preview?text=sample+text" target="_blank" rel="noopener"><span class="name">${s}</span><span class="hint">try free &rarr;</span></a>`).join("\n");
// Third-party x402 services listed at seller request. Each probe-verified before entry; date = last probe.
const THIRD_PARTY = [
  {
    name: "RADAR by Essaim-Agents",
    url: "https://radar.essaim-agents.workers.dev/v1/verify",
    desc: "Checks one factual claim against dated official sources and returns confirmed / contradicted / not found / insufficient evidence, with sources cited. $0.05 USDC per check on Base.",
    price: "0.05 USDC on Base",
    probed: "2026-12-21",
  },
  {
    name: "TokenLens AI",
    url: "https://tokenlens-ai.igor-3d2.workers.dev/v1/extract",
    desc: "Content extraction from a URL via POST - returns structured text from web pages for agent pipelines. $0.01 USDC per call; clean x402 v2 402 challenge, price matches the openapi x-payment-info, bazaar extension present.",
    price: "0.01 USDC",
    probed: "2026-12-21",
  },
];
const thirdLinks = THIRD_PARTY.map(s =>
  `<a class="tool" href="${s.url}" target="_blank" rel="noopener"><span class="name">${s.name}</span><span class="hint">${s.price} &middot; probed ${s.probed}</span></a>`
).join("\n");
const jsonld = JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", name: "Sipiteno x402 paid API catalog",
  numberOfItems: n,
  itemListElement: tools.map(s => {
    const res = wk.resources.find(r => r.url.endsWith(`/api/x402/${s}`) || (s === "x402-store-check" && String(r.url).endsWith("/api/x402-store-check")));
    return { "@type": "SoftwareApplication", name: s, url: res.url,
      description: ((res.metadata || {}).description || "").slice(0, 150),
      applicationCategory: "API", offers: { "@type": "Offer", price: "0.002", priceCurrency: "USDC" } };
  }) });
const faqJsonld = JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [
  { "@type": "Question", name: "What is x402 and how do agents pay per call?", acceptedAnswer: { "@type": "Answer", text: "x402 is the HTTP 402 payment protocol on Base. An agent calls an endpoint, receives a 402 challenge with the $0.002 USDC price, pays from its x402 wallet in the retry header, and gets the JSON result. No signup, no API keys, no subscriptions." } },
  { "@type": "Question", name: "Is there a free way to try each API before paying?", acceptedAnswer: { "@type": "Answer", text: "Yes. Every tool has a /api/x402/<tool>-preview endpoint that returns real output labeled preview:true with no charge. Click any tool below to try it free in the browser." } },
  { "@type": "Question", name: "What can AI agents use these pay-per-use APIs for?", acceptedAnswer: { "@type": "Answer", text: "Cost economics (serverless vs warm, retries, cold starts), safety checks (prompt injection, disposable domains, OFAC), crypto data (prices, gas, yields, ENS), text extraction, and agent infra utilities like UUIDs, QR codes and secure random draws." } },
  { "@type": "Question", name: "How do agents discover all 295 tools programmatically?", acceptedAnswer: { "@type": "Answer", text: "GET https://sipiteno.com/.well-known/x402 for the machine-readable registry with descriptions and input schemas, or openapi.json for OpenAPI 3. Both are free to fetch." } },
] });
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>X402 Tool Catalog - ${n} paid-per-use APIs for AI agents | Sipiteno</title>
<meta name="description" content="Browse all ${n} x402 tools on sipiteno.com. AI agents pay $0.002 USDC per call on Base: safety checks, economics, crypto, data, text extraction and more. No signup, try each tool free on its preview endpoint.">
<meta property="og:title" content="X402 Tool Catalog - ${n} pay-per-call APIs">
<meta property="og:description" content="${n} x402 tools for AI agents, $0.002 USDC per call on Base. Try free.">
<meta property="og:type" content="website">
<link rel="canonical" href="https://sipiteno.com/x402-catalog">
${style}
<script type="application/ld+json">${jsonld}</script>
<script type="application/ld+json">${faqJsonld}</script></head>
<body>
<h1>X402 Tool Catalog</h1>
<p class="sub">${n} pay-per-use tools for AI agents &middot; <span class="badge">$0.002 USDC per call</span> &middot; Base network &middot; no signup &middot; x402 protocol</p>
<p>Agents discover every tool via <code>GET /.well-known/x402</code> and <code>openapi.json</code>, pay the 402 price with an x402 wallet, and get JSON. Humans and builders can try any tool free on its preview endpoint below.</p>
<div class="grid">
${links}
</div>
<p>Full machine-readable listings: <a href="/.well-known/x402">/.well-known/x402</a> &middot; <a href="/openapi.json">openapi.json</a> &middot; MCP endpoint at <code>/api/mcp-x402</code>.</p>
<h2>Third-party x402 services</h2>
<p>Live x402 endpoints from other sellers, listed at their request and re-probed before being added. Sipiteno earns nothing from these calls; each link goes to the seller's own paid route.</p>
<div class="grid">
${thirdLinks}
</div>
<h2>Frequently asked questions</h2>
<h3>What is x402 and how do agents pay per call?</h3>
<p>x402 is the HTTP 402 payment protocol on Base. An agent calls an endpoint, receives a 402 challenge with the $0.002 USDC price, pays from its x402 wallet in the retry header, and gets the JSON result. No signup, no API keys, no subscriptions.</p>
<h3>Is there a free way to try each API before paying?</h3>
<p>Yes. Every tool has a <code>/api/x402/&lt;tool&gt;-preview</code> endpoint that returns real output labeled preview:true with no charge.</p>
<h3>What can AI agents use these pay-per-use APIs for?</h3>
<p>Cost economics (serverless vs warm, retries, cold starts), safety checks (prompt injection, disposable domains, OFAC), crypto data (prices, gas, yields, ENS), text extraction, and agent infra utilities like UUIDs, QR codes and secure random draws.</p>
<footer><p>Sipiteno &middot; updated 2026-12-12 &middot; <a href="/">sipiteno.com</a></p></footer>
</body>
</html>
`;
fs.writeFileSync(H + "/public/x402-catalog.html", page);
console.log("tools:", n, "| html bytes:", page.length, "| jsonld items:", JSON.parse(jsonld).itemListElement.length);