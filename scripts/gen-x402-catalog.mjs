// Regenerate /public/x402-catalog.html from the live x402 registry so the
// crawlable catalog page can never go stale again.
import fs from "fs";
const H = "/Users/sipi/sipiteno";
const wk = JSON.parse(fs.readFileSync(H + "/public/.well-known/x402", "utf8"));
const old = fs.readFileSync(H + "/public/x402-catalog.html", "utf8");
const style = old.match(/<style>[\s\S]*?<\/style>/)[0];
const tools = wk.resources
  .filter(r => r.url.includes("/api/x402/") && !r.url.endsWith("-preview"))
  .map(r => r.url.split("/api/x402/")[1])
  .sort();
const n = tools.length;
const links = tools.map(s =>
  `<a class="tool" href="/api/x402/${s}-preview?text=sample+text" target="_blank" rel="noopener"><span class="name">${s}</span><span class="hint">try free &rarr;</span></a>`).join("\n");
const jsonld = JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", name: "Sipiteno x402 paid API catalog",
  numberOfItems: n,
  itemListElement: tools.map(s => {
    const res = wk.resources.find(r => r.url.endsWith(`/api/x402/${s}`));
    return { "@type": "SoftwareApplication", name: s, url: res.url,
      description: ((res.metadata || {}).description || "").slice(0, 150),
      applicationCategory: "API", offers: { "@type": "Offer", price: "0.002", priceCurrency: "USDC" } };
  }) });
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
<script type="application/ld+json">${jsonld}</script></head>
<body>
<h1>X402 Tool Catalog</h1>
<p class="sub">${n} pay-per-use tools for AI agents &middot; <span class="badge">$0.002 USDC per call</span> &middot; Base network &middot; no signup &middot; x402 protocol</p>
<p>Agents discover every tool via <code>GET /.well-known/x402</code> and <code>openapi.json</code>, pay the 402 price with an x402 wallet, and get JSON. Humans and builders can try any tool free on its preview endpoint below.</p>
<div class="grid">
${links}
</div>
<p>Full machine-readable listings: <a href="/.well-known/x402">/.well-known/x402</a> &middot; <a href="/openapi.json">openapi.json</a> &middot; MCP endpoint at <code>/api/mcp-x402</code>.</p>
<footer><p>Sipiteno &middot; updated 2026-12-11 &middot; <a href="/">sipiteno.com</a></p></footer>
</body>
</html>
`;
fs.writeFileSync(H + "/public/x402-catalog.html", page);
console.log("tools:", n, "| html bytes:", page.length, "| jsonld items:", JSON.parse(jsonld).itemListElement.length);