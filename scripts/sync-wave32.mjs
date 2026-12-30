import { configuredPayTo } from "../api/_lib/pay-to.mjs";
#!/usr/bin/env node
// Wave 32 sync: add news-driven tools (splits-validator, chain-price-fit) to manifest, openapi, llms.txt (root+public).
import fs from "fs";
import { pathToFileURL } from "url";
import path from "path";

const H = "/Users/sipi/sipiteno";
const SLUGS = [
  ["x402-splits-validator", "splitsValidatorTool", "developer-tools"],
  ["x402-chain-price-fit", "chainPriceFitTool", "pricing-tools"],
  ["x402-pii-redact", "piiRedactTool", "security-tools"],
  ["x402-agent-readiness", "agentReadinessTool", "agent-readiness"],
  ["x402-payer-quality-audit", "payerQualityAuditTool", "seller-analytics"],
  ["x402-foundation-readiness", "foundationReadinessTool", "x402-foundation"],
  ["x402-monetization-gateway-readiness", "mgReadinessTool", "cloudflare-mg"],
  ["x402-mcp-listing-check", "mcpListingCheckTool", "mcp-discovery"],
  ["x402-price-intel", "priceIntelTool", "pricing-tools"],
  ["x402-sla-check", "slaCheckTool", "reliability"],
  ["x402-test-buy-readiness", "testBuyReadinessTool", "buyer-trust"],
  ["x402-quote-stability-check", "quoteStabilityCheckTool", "buyer-trust"],
  ["x402-overcharge-guard", "overchargeGuardTool", "pricing-tools"],
  ["x402-buyer-conformance-suite", "buyerConformanceSuiteTool", "buyer-trust"],
  ["x402-organic-bar-check", "organicBarCheckTool", "seller-growth"],
  ["x402-organic-progress-tracker", "organicProgressTrackerTool", "seller-growth"],
  ["x402-promoted-placement-fit", "promotedPlacementFitTool", "seo"],
  ["x402-retention-bar-check", "retentionBarCheckTool", "seller-growth"],
  ["x402-agent-credential-exposure", "agentCredentialExposureTool", "buyer-trust"],
];

const tools = [];
for (const [slug, exp, category] of SLUGS) {
  const m = await import(pathToFileURL(path.join(H, "api/_lib/x402tools/" + slug + ".mjs")).href);
  const t = m[exp];
  if (!t || t.slug !== slug) { console.error("BAD EXPORT", slug); process.exit(1); }
  tools.push([t, category]);
}

// 1. manifest
const maniPath = H + "/public/.well-known/x402";
const mani = JSON.parse(fs.readFileSync(maniPath, "utf8"));
const have = new Set(mani.resources.map(r => r.url));
for (const [t, category] of tools) {
  if (have.has("https://sipiteno.com" + t.path)) { console.log("manifest skip (exists)", t.slug); continue; }
  mani.resources.push({ url: "https://sipiteno.com" + t.path, description: t.description, methods: [t.method], category });
}
mani.mcp = "https://sipiteno.com/api/mcp-x402";
mani.openapi = "https://sipiteno.com/openapi.json";
mani.x402 = "2";
mani.accepts = [{ scheme: "exact", network: "eip155:8453", version: "2", payTo: configuredPayTo(), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" }];
fs.writeFileSync(maniPath, JSON.stringify(mani, null, 2) + "\n");
console.log("manifest resources:", mani.resources.length);

// 2. openapi.json
const oaPath = H + "/public/openapi.json";
const oa = JSON.parse(fs.readFileSync(oaPath, "utf8"));
for (const [t] of tools) {
  if (oa.paths[t.path]) { console.log("openapi skip", t.slug); continue; }
  const params = Object.entries(t.params).map(([name, p]) => ({
    name, in: "query", required: t.required.includes(name),
    schema: { type: "string" },
    description: p.description || name,
    example: String(t.exampleQuery[name] ?? "")
  }));
  oa.paths[t.path] = { get: { summary: t.serviceName.replace(/^Sipiteno /, ""), description: t.description, parameters: params,
    responses: { "200": { description: "paid result" }, "402": { description: "x402 v2 payment challenge" } } } };
}
fs.writeFileSync(oaPath, JSON.stringify(oa, null, 2) + "\n");
console.log("openapi paths:", Object.keys(oa.paths).length);

// 3. llms.txt (root + public)
const lineFor = (t) => {
  const short = t.serviceName.replace(/^Sipiteno /, "");
  const firstSentences = t.description.split(/(?<=\.)\s+/).slice(1).join(" ").replace(/ Params:.*$/, "").trim();
  return `- [${short}](https://sipiteno.com${t.path}): ${t.slug} ${firstSentences} $${t.priceLabel}/call.`;
};
for (const f of [H + "/llms.txt", H + "/public/llms.txt"]) {
  let txt = fs.readFileSync(f, "utf8");
  const add = tools.map(([t]) => lineFor(t)).filter(l => !txt.includes(l.split("](")[1].split(")")[0]));
  if (add.length) {
    if (!txt.endsWith("\n")) txt += "\n";
    txt += add.join("\n") + "\n";
    fs.writeFileSync(f, txt);
  }
  console.log(path.basename(f), "appended", add.length);
}
console.log("WAVE32 SYNC DONE");
