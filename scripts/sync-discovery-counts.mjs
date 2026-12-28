#!/usr/bin/env node
// Rewrite discovery artifacts from the PAID registry (single source of truth).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { PAID } from "../api/mcp-x402.mjs";

const paid = PAID.length;
const mcp = paid + 1;

function writeJson(path, data, pretty = true) {
  writeFileSync(path, (pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data)) + "\n");
}

const agent = JSON.parse(readFileSync("public/agent.json", "utf8"));
agent.description = `${paid} paid API tools for AI agents via x402 v2 on Base. Every endpoint has a free -preview twin that returns a sample result without payment.`;
writeJson("public/agent.json", agent);


const wkAgent = JSON.parse(readFileSync("public/.well-known/agent.json", "utf8"));
wkAgent.description = `${paid} pay-per-call x402 APIs for AI agents: x402 preflight, trust checks, OFAC sanctions screening, IBAN/BIC validation, EU VAT VIES checks, domain trust, Base token safety, and pre-sign tx guards. Free preview on every tool, no API keys.`;
writeJson("public/.well-known/agent.json", wkAgent);

const postmanItems = PAID.map((p) => {
  const path = p.tool.path;
  const method = p.method || "GET";
  const urlPath = path.replace(/^\//, "").split("/");
  const req = {
    method,
    header: [{ key: "Accept", value: "application/json" }],
    url: { raw: `https://sipiteno.com${path}`, host: ["sipiteno.com"], path: urlPath },
    description: p.tool.serviceName || p.slug,
  };
  if (method === "POST") {
    req.header.push({ key: "Content-Type", value: "application/json" });
    req.body = { mode: "raw", raw: JSON.stringify(p.tool.exampleQuery || {}) };
  }
  return { name: `${method} ${path}`, request: req };
});
const postman = {
  info: {
    name: "Sipiteno agent pre-checks (x402)",
    _postman_id: "a1b2c3d4-sipi-4x402-prechecks",
    description: `All ${paid} Sipiteno pay-per-call APIs (x402, USDC on Base). Import this collection and call any endpoint; free previews return the paid price string. Spec: https://sipiteno.com/openapi.json`,
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: [{ name: "X402", item: postmanItems }],
};
writeFileSync("public/postman_collection.json", JSON.stringify(postman) + "\n");

const htmlPath = "public/x402-catalog.html";
let html = readFileSync(htmlPath, "utf8");
const itemListElement = PAID.map((p) => ({
  "@type": "SoftwareApplication",
  name: p.slug === "store-check" ? "x402-store-check" : p.slug,
  url: `https://sipiteno.com${p.tool.path}`,
  description: String(p.tool.description || "").slice(0, 150),
  applicationCategory: "API",
  offers: { "@type": "Offer", price: String(p.tool.priceLabel || (p.tool.priceAtomic / 1e6)), priceCurrency: "USDC" },
}));
const jsonld = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "Sipiteno x402 paid API catalog",
  numberOfItems: paid,
  itemListElement,
});
html = html.replace(
  /<script type="application\/ld\+json">\{"@context":"https:\/\/schema.org","@type":"ItemList"[\s\S]*?<\/script>/,
  `<script type="application/ld+json">${jsonld}</script>`,
);
html = html.replace(/\b\d+ pay-per-use tools\b/, `${paid} pay-per-use tools`);
html = html.replace(/\b\d+ paid-per-use APIs\b/, `${paid} paid-per-use APIs`);
html = html.replace(/Browse all \d+ x402 tools/, `Browse all ${paid} x402 tools`);
html = html.replace(/content="\d+ x402 tools/, `content="${paid} x402 tools`);
writeFileSync(htmlPath, html);

// MCP landing page: total MCP tools = paid + free list_tools_pricing.
const mcpPagePath = "public/mcp-tools-pay-per-call.html";
if (existsSync(mcpPagePath)) {
  let page = readFileSync(mcpPagePath, "utf8");
  page = page
    .replace(/\b\d+ live MCP tools\b/g, `${mcp} live MCP tools`)
    .replace(/\bfor \d+ tools: \d+ paid\b/g, `for ${mcp} tools: ${paid} paid`)
    .replace(/\bserver, \d+ tools,/g, `server, ${mcp} tools,`)
    .replace(/\b\d+ paid tools from\b/g, `${paid} paid tools from`)
    .replace(/\blists \d+ tools: \d+ paid\b/g, `lists ${mcp} tools: ${paid} paid`)
    .replace(/\b\d+ tools &middot;/g, `${mcp} tools &middot;`);
  writeFileSync(mcpPagePath, page);
}

// llms-full header must not carry a stale page count or verification date.
// The full paid list itself is appended by gen-llms-short.mjs at build time.
for (const file of ["llms-full.txt", "public/llms-full.txt"]) {
  if (!existsSync(file)) continue;
  let s = readFileSync(file, "utf8");
  s = s
    .replace(
      /^> This file indexes .*$/m,
      `> This file indexes site pages and appends the full list of ${paid} paid x402 tools below.`,
    )
    .replace(/^> It is generated from sitemap\.xml.*\n> every URL below was verified.*$/m,
      "> The paid tool list is regenerated from the live registry at build time.")
    .replace(/^> The paid tool list is regenerated from the live registry at build time\.$/m,
      "> The paid tool list is regenerated from the live registry at build time.");
  writeFileSync(file, s);
}

console.log(`synced discovery artifacts to paid=${paid} mcp=${mcp}`);
