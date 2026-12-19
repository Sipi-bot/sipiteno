// gen-llms-short.mjs (SWE, 16 Dec 2026): short /llms.txt (< 10 KB) for AI agents.
// - positions Sipiteno as pay-per-call x402 tools for AI agents (no old consultancy text)
// - one tool count from the paid tool registry (scripts/seo-facts.mjs)
// - links crawlable /x402-tools/<slug> pages, never robots-blocked /api/ URLs
// - names the MCP Registry server com.sipiteno/agent-prechecks (browser GET on /mcp returns 405)
// The full tool list goes to /llms-full.txt (existing site index kept, list appended).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { toolFacts, pageSlugFor } from "./seo-facts.mjs";

const F = toolFacts();
const RANGE = `${F.minPrice} to ${F.maxPrice}`;
const TOP = ["preflight", "trust-check", "package-guard", "token-safety", "tx-guard", "sign-or-stop", "sanctions-screen", "iban-check", "vat-check", "domain-trust"];
const pageExists = (p) => existsSync(`public/x402-tools/${p}/index.html`);
const link = (t) => {
  if (t.slug === "catalog") return "https://sipiteno.com/x402-catalog";
  const p = pageSlugFor(t);
  return pageExists(p) ? `https://sipiteno.com/x402-tools/${p}` : "https://sipiteno.com/x402-tools";
};
const oneLine = (s, cap = 170) => {
  s = String(s).replace(/\s+/g, " ").trim();
  // Sentence end = punctuation followed by a space, but not an abbreviation such as "U.S.".
  const ends = [...s.matchAll(/[.!?](?=\s|$)/g)].filter((m) => !/\b(?:U\.S|e\.g|i\.e|etc)$/i.test(s.slice(0, m.index)));
  const first = ends.length ? s.slice(0, ends[0].index + 1) : s;
  if (first.length >= 30 && first.length <= cap) return first;
  if (s.length <= cap) return s;
  const head = s.slice(0, cap);
  const clause = Math.max(head.lastIndexOf("; "), head.lastIndexOf(", "), head.lastIndexOf(": "));
  if (clause >= 40) return head.slice(0, clause) + ".";
  return head.replace(/\s+\S*$/, "") + "...";
};

const top = TOP.map((sl) => F.tools.find((t) => t.slug === sl)).filter(Boolean);
const lines = [];
lines.push("# Sipiteno");
lines.push("");
lines.push(`> Sipiteno sells ${F.count} pay-per-call x402 tools for AI agents on Base. An agent calls a tool over HTTP, pays ${RANGE} per call in USDC with the x402 protocol, and gets a JSON answer. Payment is also possible with MPP (Tempo), and via XRPL by opt-in. No API key, no account, no subscription. Every tool has a free preview.`);
lines.push("");
lines.push("Operated by Sipiteno Ltd, Larnaca, Cyprus. Contact: sales@sipiteno.com");
lines.push("");
lines.push("Independently checked by What Agents Buy: https://whatagentsbuy.com/s/sipiteno.com");
lines.push("");
lines.push("## How an agent pays");
lines.push("");
lines.push("1. Call the free preview of a tool to see the answer format. The preview is not charged.");
lines.push("2. Call the paid endpoint. It answers HTTP 402 with the price and payment details.");
lines.push("3. Pay in USDC on Base (or with MPP Tempo, or via XRPL by opt-in) and repeat the call to get the full JSON answer.");
lines.push("");
lines.push("## Key pages");
lines.push("");
lines.push("- [All x402 tools](https://sipiteno.com/x402-tools): one page listing every tool");
lines.push("- [x402 preflight tools compared](https://sipiteno.com/x402-preflight-tools-compared): how four endpoint-vetting tools differ (stored probes vs live checks vs on-chain receipts vs verdicts), with dated sources; free read");
lines.push("- [ACP vs UCP vs AP2 vs x402 compared](https://sipiteno.com/agentic-commerce-protocols-compared): which agent payment protocol standardises what, stewards, discovery files and scale, all dated Dec 2026; free read");
lines.push("- [AI discovery check](https://sipiteno.com/ai-discovery-check): free audit of a site's llms.txt, AI crawler rules in robots.txt and discovery links");
lines.push("- [llms.txt generator](https://sipiteno.com/llms-txt-generator): free builder for an AI discovery llms.txt file");
lines.push("- [AI robots.txt generator](https://sipiteno.com/ai-robots-txt-generator): free per-crawler allow/block rules for GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot and more");
lines.push("- [FAQ schema generator](https://sipiteno.com/schema-faq-generator): free FAQPage JSON-LD builder so AI assistants can quote your answers");
lines.push("- [AGENTS.md generator](https://sipiteno.com/agents-md-generator): free AGENTS.md builder for AI coding agents working in your repository");
lines.push("- [Agent skill generator](https://sipiteno.com/agent-skill-generator): free SKILL.md builder to package a workflow as a reusable agent skill");
lines.push("- [MCP server.json generator](https://sipiteno.com/mcp-server-json-generator): free manifest builder for the official MCP Registry, matching the 2025-12-11 schema");
lines.push("- [MCP config generator](https://sipiteno.com/mcp-config-generator): free ready-to-paste MCP install snippets for Claude Desktop, Cursor, Claude Code, Windsurf and VS Code");
lines.push("- [Tool schema generator](https://sipiteno.com/tool-schema-generator): free JSON Schema builder for tool calling in OpenAI, Anthropic and MCP formats");
lines.push("- [llms.txt validator](https://sipiteno.com/llms-txt-validator): free format check for your llms.txt against the llmstxt.org spec, line by line");
lines.push("- [MCP server.json validator](https://sipiteno.com/mcp-server-json-validator): free paste-and-check for your server.json against the official MCP Registry 2025-12-11 schema");
lines.push("- [robots.txt validator](https://sipiteno.com/robots-txt-validator): free syntax check plus AI crawler coverage report for your robots.txt");
lines.push("- [FAQ schema validator](https://sipiteno.com/faq-schema-validator): free paste-and-check for JSON-LD FAQPage markup against the schema.org rich-result format");
lines.push("- [SKILL.md validator](https://sipiteno.com/skill-md-validator): free check for agent skill files - frontmatter name pattern, description trigger quality, allowed-tools format");
lines.push("- [AGENTS.md validator](https://sipiteno.com/agents-md-validator): free structure check plus secret leak scan for your agent instructions file");
lines.push("- [MCP config validator](https://sipiteno.com/mcp-config-validator): free entry-by-entry check for your mcpServers JSON - stdio command vs remote url, args, env, headers");
lines.push("- [A2A agent card validator](https://sipiteno.com/a2a-agent-card-validator): free check for your A2A agent-card.json against the official a2aproject spec v1.0.0 - interfaces, capabilities, MIME modes, skills, provider");
lines.push("- [A2A agent card generator](https://sipiteno.com/a2a-agent-card-generator): free builder for a valid A2A agent-card.json - skills with tags, capabilities, MIME modes, ready for /.well-known/agent-card.json");
lines.push("- [Agent pricing manifest](https://sipiteno.com/agent-pricing-manifest): free generator for a machine-readable pricing.json that AI agents can parse - per-endpoint prices, currency, units, plus a discovery link tag");
lines.push("- [Pricing manifest validator](https://sipiteno.com/pricing-manifest-validator): free entry-by-entry check for your pricing.json - base URL, ISO currency, positive per-endpoint prices and units");
lines.push("- [Webhook signature checker](https://sipiteno.com/webhook-signature-checker): free client-side HMAC-SHA256 verification of webhook callbacks - plain hex, base64 and timestamped t=,v1= schemes");
lines.push("- [Webhook test event generator](https://sipiteno.com/webhook-test-event-generator): free signed test payloads for webhook receivers - valid header, tampered negative-test variant, ready curl command");
lines.push("- [Webhook retry schedule generator](https://sipiteno.com/webhook-retry-schedule-generator): free backoff policy builder for failed webhook deliveries - exact timetable, JSON policy and pseudocode with jitter");
lines.push("- [API bill estimator](https://sipiteno.com/api-bill-estimator): free monthly and yearly cost calculator for the paid APIs your agent calls - per provider breakdown, retry margin, one stack total");
lines.push("- [API usage invoice generator](https://sipiteno.com/api-usage-invoice-generator): free invoice builder for per-call API sellers - usage lines, EU VAT with reverse-charge note, printable totals");
lines.push("- [API status page generator](https://sipiteno.com/api-status-page-generator): free static statuspage.io alternative for API sellers - component status, incident history, self-contained HTML plus status JSON");
lines.push("- [SLA uptime calculator](https://sipiteno.com/sla-uptime-calculator): free allowed-downtime calculator for any availability target and period, plus reverse mode to check real downtime against an SLA");
lines.push("- [SLA credit calculator](https://sipiteno.com/sla-credit-calculator): free service-credit estimator - monthly spend and achieved availability against a typical cloud-style tier table, both sides can check");
lines.push("- [MRR churn calculator](https://sipiteno.com/mrr-churn-calculator): free subscription loss math for API product sellers - gross churn rate, net new MRR, net revenue retention and a 12-month compounding warning");
lines.push("- [API break-even calculator](https://sipiteno.com/api-break-even-calculator): free break-even math for paid APIs - calls needed per month to cover the fixed bill, per-day figure, and minimum price per call from realistic volume");
lines.push("- [Chargeback cost calculator](https://sipiteno.com/chargeback-cost-calculator): free true-cost math for card disputes - revenue forced back plus non-refundable fees, dispute rate against the 0.90% card-network threshold");
lines.push("- [Freemium conversion calculator](https://sipiteno.com/freemium-conversion-calculator): free free-to-paid funnel math - paid customers and new MRR per month, the steady-state ceiling churn sets, and the conversion rate needed for a revenue target");
lines.push("- [Annual vs monthly pricing calculator](https://sipiteno.com/annual-vs-monthly-calculator): free annual-plan pricing math - the true effective discount behind a planned annual price, months-free equivalent, upfront cash per customer, and the annual price for any target discount");
lines.push("- [Tiered pricing calculator](https://sipiteno.com/tiered-pricing-calculator): free tiered API pricing math - up to three tiers priced as slices of usage, exact cost per tier at any monthly volume, the blended rate buyers compare, and the saving vs a flat rate");
lines.push("- [CAC payback calculator](https://sipiteno.com/cac-payback-calculator): free unit economics for subscriptions - customer lifetime value from price, margin and churn, months until a customer pays back acquisition cost, and the LTV to CAC ratio with healthy benchmarks");
lines.push("- [SaaS valuation calculator](https://sipiteno.com/saas-valuation-calculator): free exit-value estimate for micro-SaaS - profit (SDE) or ARR against growth and churn gives the multiple range small SaaS buyers typically pay and the valuation band");
lines.push("- [Agent task cost calculator](https://sipiteno.com/agent-task-cost-calculator): free calculator for the true cost of one agent run and the per-call price that keeps your margin");
lines.push("- [Pricing](https://sipiteno.com/pricing): price per call for every tool, grouped by price");
lines.push("- [x402 catalog](https://sipiteno.com/x402-catalog): catalog with free preview links");
lines.push("- [Use Sipiteno tools inside Claude, ChatGPT and Cursor](https://sipiteno.com/connect): add the remote MCP server https://sipiteno.com/mcp");
lines.push("- [EU VAT number validation API](https://sipiteno.com/eu-vat-number-validation-api): VIES check, $0.01 per call, free preview");
lines.push("- [IBAN validation API](https://sipiteno.com/iban-validation-api): length, mod-97, SEPA scope, optional BIC fit, $0.005 per call, free preview");
lines.push("- [Sanctions screening API](https://sipiteno.com/sanctions-screening-api): OFAC SDN and Consolidated lists, $0.005 per call, free preview");
lines.push("- [Payee checks before an AI agent pays an invoice](https://sipiteno.com/agent-payee-checks): VAT, IBAN and OFAC checks, $0.02 per payee");
lines.push("- [EU VAT check: free VIES API vs pay-per-call](https://sipiteno.com/eu-vat-check-vs-vies)");
lines.push("");
lines.push("## Core pre-check tools");
lines.push("");
for (const t of top) lines.push(`- [${t.name}](${link(t)}): ${t.price} per call. ${oneLine(t.description)}`);
lines.push("");
lines.push("## Market data");
lines.push("");
lines.push("- [What x402 APIs actually charge](https://sipiteno.com/x402-price-benchmarks): real price distribution from 752 priced listings - median $0.005, p25 $0.002, p90 $0.06, price bands per category");
lines.push("- [Which x402 categories are saturated](https://sipiteno.com/x402-category-saturation): per-category listing counts across 2,136 sellers, crowded vs wide-open categories");
lines.push("- [Listing compliance checklist](https://sipiteno.com/x402-listing-compliance): 10-point checklist of what x402 directory reviewers reject, with the 54% single-listing stat");
lines.push("");
lines.push("## Machine-readable discovery");
lines.push("");
lines.push("- MCP server (MCP Registry name): com.sipiteno/agent-prechecks, streamable HTTP at https://sipiteno.com/mcp");
lines.push("- x402 manifest: https://sipiteno.com/.well-known/x402");
lines.push("- OpenAPI: https://sipiteno.com/openapi.json");
lines.push("- Postman collection (all ops, importable by URL): https://sipiteno.com/postman_collection.json");
lines.push(`- Full tool list (${F.count} tools with price): https://sipiteno.com/llms-full.txt`);
lines.push("- Sitemap: https://sipiteno.com/sitemap.xml");
lines.push("");
lines.push("## Other Sipiteno offers");
lines.push("");
lines.push("- [Monday Dial Sheet](https://sipiteno.com/monday-dial-sheet): call sheets for appointment-setting agencies");
lines.push("- [Research lists](https://sipiteno.com/research-list): raw rows of local businesses");
lines.push("");
const short = lines.join("\n");
writeFileSync("llms.txt", short);
writeFileSync("public/llms.txt", short);

// Full list appended to llms-full.txt (idempotent via markers).
const START = "<!-- x402-full-tool-list:start -->";
const END = "<!-- x402-full-tool-list:end -->";
const full = [START, "", `## x402 tools: full list (${F.count} paid tools)`, "", `Pay per call in USDC on Base, ${RANGE} per call. Each link is the tool's page with its free preview.`, ""];
for (const t of [...F.tools].sort((a, b) => a.slug.localeCompare(b.slug))) {
  full.push(`- [${t.name}](${link(t)}): ${t.price} per call`);
}
full.push("", END, "");
for (const file of ["llms-full.txt", "public/llms-full.txt"]) {
  if (!existsSync(file)) continue;
  let s = readFileSync(file, "utf8");
  const i = s.indexOf(START), j = s.indexOf(END);
  if (i !== -1 && j !== -1) s = s.slice(0, i) + s.slice(j + END.length).replace(/^\n+/, "");
  s = s.replace(/\s*$/, "\n\n") + full.join("\n");
  writeFileSync(file, s);
}
console.log(`llms: short ${Buffer.byteLength(short)} bytes, ${F.count} tools, ${top.length} core tools`);
