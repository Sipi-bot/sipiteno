// gen-llms-short.mjs (SWE, 16 Dec 2026): short /llms.txt (< 10 KB) for AI agents.
// - positions Sipiteno as pay-per-call x402 tools for AI agents (no old consultancy text)
// - one tool count from the paid tool registry (scripts/seo-facts.mjs)
// - links crawlable /x402-tools/<slug> pages, never robots-blocked /api/ URLs
// - names the MCP Registry server com.sipiteno/agent-prechecks (browser GET on /mcp returns 405)
// The full tool list goes to /llms-full.txt (existing site index kept, list appended).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { toolFacts, pageSlugFor } from "./seo-facts.mjs";
import { baseFacilitatorDiscovery } from "../api/_lib/x402-paid.mjs";

const F = toolFacts();
const RANGE = `${F.minPrice} to ${F.maxPrice}`;
const BASE_FACILITATOR = baseFacilitatorDiscovery(process.env);
const TOP = ["vendor-legal-audit", "preflight", "fx-rate", "trust-check", "package-guard", "token-safety", "tx-guard", "sign-or-stop", "sanctions-screen", "iban-check", "vat-check", "domain-trust"];
const pageExists = (p) => existsSync(`public/x402-tools/${p}/index.html`);
const link = (t) => {
  if (t.slug === "catalog") return "https://sipiteno.com/x402-catalog";
  if (t.slug === "vendor-legal-audit") return "https://sipiteno.com/vendor-legal-risk-api-for-ai-agents";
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
lines.push(`> Sipiteno sells ${F.count} pay-per-call x402 tools for AI agents on Base. An agent calls a tool over HTTP, pays ${RANGE} per call in USDC with the x402 protocol, and gets a JSON answer. The 402 challenge accepts list Base USDC (eip155:8453) and BSC USDC (eip155:56) rails; MPP (Tempo) arrives as a separate MPP-PROBLEM/MPP challenge header on the same 402, and XRPL is opt-in via ?rail=xrpl. No API key needed for pay-per-call. Every tool has a free preview.`);
lines.push("");
lines.push("Operated by Sipiteno Ltd, Larnaca, Cyprus. Contact: sales@sipiteno.com");
lines.push("");
lines.push("Independently checked by What Agents Buy: https://whatagentsbuy.com/s/sipiteno.com");
lines.push("");
lines.push("## How an agent pays");
lines.push("");
lines.push("1. Call the free preview of a tool to see the answer format. The preview is not charged.");
lines.push("2. Call the paid endpoint. It answers HTTP 402 with the price and payment details.");
lines.push(`3. Pay in USDC on Base or BSC (accepts in the 402), or MPP Tempo via the MPP challenge header, or XRPL opt-in via ?rail=xrpl, and repeat the call to get the full JSON answer. Base settlement uses the ${BASE_FACILITATOR.name} (${BASE_FACILITATOR.url}).`);
lines.push("4. Card plans: /pricing Starter $29 / Pro $99, sipi_ key. Agent Compliance Pack: /compliance-pack.");
lines.push("");
lines.push("## Key pages");
lines.push("");
lines.push("- [All x402 tools](https://sipiteno.com/x402-tools): one page listing every tool");
lines.push("- [x402 preflight tools compared](https://sipiteno.com/x402-preflight-tools-compared): four endpoint-vetting approaches, dated sources; free read");
lines.push("- [ACP vs UCP vs AP2 vs x402 compared](https://sipiteno.com/agentic-commerce-protocols-compared): what each payment protocol standardises, dated Dec 2026; free read");
lines.push("- [AI discovery check](https://sipiteno.com/ai-discovery-check): free audit of llms.txt, AI crawler rules and discovery links");
lines.push("- [Agent commerce protocol scanner](https://sipiteno.com/agent-commerce-check): free scan of a store's UCP discovery, robots policy, Product data, llms.txt and sitemap");
lines.push("- [Poppy readiness check](https://sipiteno.com/poppy-readiness-check): free scan of a domain's Poppy file at /.well-known/poppy.json");
lines.push("- [WooCommerce UCP checklist](https://sipiteno.com/woocommerce-ucp-checklist): 9-point agent-readiness checklist for Woo stores; free scan");
lines.push("- [Pricing](https://sipiteno.com/pricing): price per call for every tool, grouped by price");
lines.push("- [Agent Compliance Pack](https://sipiteno.com/compliance-pack): $29/month, 2,500 requests across 10 compliance APIs, card via Stripe, sipi_ key");
lines.push("- [All-Access](https://sipiteno.com/pricing): $490/year bundle with Compliance API Pro, SanctionsAI Starter, 402Watch (up to 5 domains), PaidByBots Fast-Track and Launch Boost");
lines.push("- [x402 catalog](https://sipiteno.com/x402-catalog): catalog with free preview links");
lines.push("- [x402 catalog (HTML)](https://sipiteno.com/x402-catalog.html): the catalog as a browsable HTML page");
lines.push("- [Agent Fleet Digest](https://sipiteno.com/agent-fleet-digest): weekly report on what 2,100+ sellers list at which price ($29/mo)");
lines.push("- [402Watch](https://sipiteno.com/x402watch): buyer-perspective canary for x402 sellers; $29/month");
lines.push("- [Seller Fix Sprint](https://buy.stripe.com/8x2dR8cFdeZOeMS2fC0x22c): $149 one-time, one seller host, fixes or exact patches, retest evidence, listing and claim alignment, dated proof note, credited toward the $750 Organic Payer Audit within 14 days, no material gap no charge, price before any tax that may apply");
lines.push("- [Organic Payer Audit](https://sipiteno.com/audit): $750 one-time, free sample first, $29 Fix Pack and $149 Seller Fix Sprint credited within 14 days, no material gap no charge");
lines.push("- [402 Preflight Checker](https://sipiteno.com/preflight): free 0 to 100 score, top 3 leaks, unpaid probes only");
lines.push("- [Agent Discovery Rank Tracker](https://sipiteno.com/rank-tracker): free 5-query PaidByBots rank sample, $29 per month Watch bundle for 25 queries with weekly rank history, $99 Category Rank Report, sponsored labelled and separate, rank never for sale, verified paid calls zero until tx hash");
lines.push("- [Paid Call Webhook Router](https://sipiteno.com/webhook-router): free test webhook with test_flag true, never counted as paid; Watch Pro $49 per month routes paid_call_verified, probe_failing, probe_recovered and weekly_summary events to Slack, Telegram, Discord or generic webhook for Zapier, Make or n8n; base Watch $29 per month; route_unconfirmed stated, coverage confirmed before payment, verified paid calls zero until tx hash");
lines.push("- [x402 Demand Index](https://sipiteno.com/demand-index): weekly dated probe evidence, method published, no invented volume");
lines.push("- [Merchant UCP Audit](https://sipiteno.com/merchants): free scan, audit $149, Launch Check $499");
lines.push("- [Three doors](https://sipiteno.com/three-doors): Seller free readiness sample, $149 Fix Sprint, $750 Audit, Watch after proof; Merchant free scan, $149 audit, $499 Launch Check, monitoring after a proven gap; Funnel free snapshot, $149 teardown, $499 fix sprint; price before any tax that may apply");
lines.push("- [Agent Launch](https://sipiteno.com/pricing): $499 one-time merchant launch");
lines.push("- [Prepaid credits](https://sipiteno.com/pricing): $10 or $29 one-time packs, 12-month validity, sipi_ key on every paid endpoint");
lines.push("- Outcome bundles: [bundle-payee-clearance](https://sipiteno.com/api/x402/bundle-payee-clearance) ($0.15, preview [bundle-payee-clearance-preview](https://sipiteno.com/api/x402/bundle-payee-clearance-preview)), [bundle-vendor-onboarding](https://sipiteno.com/api/x402/bundle-vendor-onboarding) ($0.35, preview [bundle-vendor-onboarding-preview](https://sipiteno.com/api/x402/bundle-vendor-onboarding-preview)), [bundle-x402-seller-audit](https://sipiteno.com/api/x402/bundle-x402-seller-audit) ($0.50, preview [bundle-x402-seller-audit-preview](https://sipiteno.com/api/x402/bundle-x402-seller-audit-preview)), [counterparty-dossier](https://sipiteno.com/api/x402/counterparty-dossier) ($1.50, preview [counterparty-dossier-preview](https://sipiteno.com/api/x402/counterparty-dossier-preview))");
lines.push("- [State of x402 sellers](https://sipiteno.com/x402-seller-scorecard): payment-conformance scorecard of 44 paid routes, probed 23 Dec 2026; free read");
lines.push("- [Connect Claude, ChatGPT, Cursor](https://sipiteno.com/connect): remote MCP server https://sipiteno.com/mcp");
lines.push("- [Pay-per-call compliance audit API](https://sipiteno.com/pay-per-call-compliance-audit-api-alternative): cookie-consent-audit and wcag-page-audit at $0.03 USDC per call");
lines.push(`- [${F.count + 1} live MCP tools with pay-per-call pricing](https://sipiteno.com/mcp-tools-pay-per-call): https://sipiteno.com/mcp, ${F.count} paid tools plus free list_tools_pricing`);
lines.push("- [Claude MCP Skills](https://sipiteno.com/claude-mcp-skills-for-paid-mcp-servers): SKILL.md over a paid MCP server");
lines.push("- [WCAG page audit](https://sipiteno.com/api/x402/wcag-page-audit): static WCAG 2.2 A/AA audit of one public HTML page, $0.03/call");
lines.push("- [Cookie consent audit](https://sipiteno.com/api/x402/cookie-consent-audit): GDPR and ePrivacy pre-consent check of one public HTML page, $0.03/call");
lines.push("- [Lookalike domain scan](https://sipiteno.com/api/x402/lookalike-domain-scan): deterministic typosquat permutations resolved via DNS-over-HTTPS, $0.25/call");
lines.push("- [EU EORI check](https://sipiteno.com/api/x402/eori-check): validate up to 10 EU EORI numbers against EOS, $0.01/call");
lines.push("- [npm license audit](https://sipiteno.com/api/x402/npm-license-audit): runtime dependency license tree from registry.npmjs.org, $0.03/call");
lines.push("- [Wave 2 audits](https://sipiteno.com/x402-tools): security-txt-audit, privacy-policy-gdpr-gap, saas-pricing-page-extract, pypi-license-audit, openapi-agent-readiness-audit");
lines.push("- [Registry pre-checks](https://sipiteno.com/registry-and-adstxt-precheck-apis-for-agents): adstxt-audit, fatca-giin-check, mic-lookup, nonprofit-eligibility-check");
lines.push("- Free builders (sipiteno.com/<slug>): llms-txt-generator, ai-robots-txt-generator, schema-faq-generator, agents-md-generator, agent-skill-generator, mcp-server-json-generator, mcp-config-generator, tool-schema-generator, agent-pricing-manifest, webhook-test-event-generator, api-status-page-generator, api-usage-invoice-generator");
lines.push("- Free validators (sipiteno.com/<slug>): llms-txt-validator, mcp-server-json-validator, robots-txt-validator, faq-schema-validator, skill-md-validator, agents-md-validator, mcp-config-validator, a2a-agent-card-validator, pricing-manifest-validator, webhook-signature-checker, ucp-validator");
lines.push("- Free calculators (sipiteno.com/<slug>): api-bill-estimator, sla-uptime-calculator, sla-credit-calculator, mrr-churn-calculator, api-break-even-calculator, chargeback-cost-calculator, freemium-conversion-calculator, annual-vs-monthly-calculator, tiered-pricing-calculator, cac-payback-calculator, saas-valuation-calculator, agent-task-cost-calculator");
lines.push("- Flagship paid APIs (sipiteno.com/<slug>, free preview each): eu-vat-number-validation-api ($0.05/call), iban-validation-api ($0.005), sanctions-screening-api ($0.10), bundle-payee-clearance (VAT+IBAN+OFAC payee screen, $0.15/call, preview bundle-payee-clearance-preview), vendor-legal-risk-api-for-ai-agents (ToS/Privacy/DPA audit, $0.50/call)");
lines.push("");
lines.push("## Core pre-check tools");
lines.push("");
for (const t of top) {
  const blurb = t.slug === "fx-rate" ? "ECB reference rates for 30 currencies." : oneLine(t.description);
  lines.push(`- [${t.name}](${link(t)}): ${t.price} per call. ${blurb}`);
}
lines.push("- [Agent Payee Checks](https://sipiteno.com/api/x402/agent-payee-checks): $0.02 per payee. Screen a payee before an agent pays: EU VAT (VIES), IBAN/BIC format and checksum, OFAC sanctions name screen, optional EORI.");
lines.push("");
lines.push("## Compliance flagship examples");
lines.push("");
lines.push("Live slugs: vendor-legal-audit, vat-check (EU VAT / VIES), sanctions-screen. Preview is free. Unpaid paid URL returns HTTP 402. MCP: POST https://sipiteno.com/mcp or /mcp/compliance.");
lines.push("curl -sS \"https://sipiteno.com/api/x402/vat-check-preview?vat=IE6388047V\"");
lines.push("curl -sS -D - \"https://sipiteno.com/api/x402/vat-check?vat=IE6388047V\"");
lines.push("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"vat_check\",\"arguments\":{\"vat\":\"IE6388047V\"}}}");
lines.push("curl -sS \"https://sipiteno.com/api/x402/sanctions-screen-preview?name=Viktor%20Bout&type=individual\"");
lines.push("curl -sS -D - \"https://sipiteno.com/api/x402/sanctions-screen?name=Viktor%20Bout&type=individual\"");
lines.push("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"sanctions_screen\",\"arguments\":{\"name\":\"Viktor Bout\",\"type\":\"individual\"}}}");
lines.push("curl -sS \"https://sipiteno.com/api/x402/vendor-legal-audit-preview?domain=stripe.com\"");
lines.push("curl -sS -D - \"https://sipiteno.com/api/x402/vendor-legal-audit?domain=stripe.com\"");
lines.push("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"vendor_legal_audit\",\"arguments\":{\"domain\":\"stripe.com\"}}}");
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
lines.push(`- x402 manifest: https://sipiteno.com/.well-known/x402 (Base facilitator: ${BASE_FACILITATOR.url})`);
lines.push("- Full multi-network x402 manifest (all payment networks): https://sipiteno.com/.well-known/x402.json");
lines.push("- OpenAPI: https://sipiteno.com/openapi.json");
lines.push("- Postman collection (all ops, importable by URL): https://sipiteno.com/postman_collection.json");
lines.push(`- Full tool list (${F.count} tools with price): https://sipiteno.com/llms-full.txt`);
lines.push("- Sitemap: https://sipiteno.com/sitemap.xml");
lines.push("- Attribution supported: send X-PaidByBots-Ref and/or X-Sipi-Referral on paid calls; the unpaid 402 echoes sanitized values in response headers and body.attribution, and paid success logs the referrer. Signed receipts are spec only today and are not returned live. Attribution and signed receipt spec: https://paidbybots.com/attribution-spec");
lines.push("");
lines.push("## Other Sipiteno offers");
lines.push("");
lines.push("- [Monday Dial Sheet](https://sipiteno.com/monday-dial-sheet): call sheets for appointment-setting agencies");
lines.push("- [Research lists](https://sipiteno.com/research-list): raw rows of local businesses");
lines.push("");
lines.push("## Payee Card (free)");
lines.push("- https://sipiteno.com/payee-card: paste x402 payments, see which suppliers have no legal name, copy a request, or make a payee.json card.");
lines.push("- https://sipiteno.com/payee-card/guides/book-x402-payments: Group agent payments by supplier domain, match each transaction, then ask each seller for a legal name, address and VAT number. Steps and a free tool.");
lines.push("- https://sipiteno.com/payee-card/guides/x402-vat-invoice: EU buyers need more than a transaction hash. Which seller details VAT invoice rules ask for, where the EUR 100 simplified invoice stops, and what to publish.");
lines.push("- https://sipiteno.com/payee-card/guides/x402-receipt-tools: x402receipts, Traceipt, Billify and Payee Card side by side: who each one is for, what it gives you, the price shown, and how it names the supplier.");
lines.push("- https://sipiteno.com/payee-card/guides/x402-bazaar-listing: An x402 endpoint needs discovery metadata, a real 402 response and a paid call through the CDP Facilitator. Check these five things in order.");
lines.push("");
const short = lines.join("\n");
writeFileSync("llms.txt", short);
writeFileSync("public/llms.txt", short);

// Full list appended to llms-full.txt (idempotent via markers).
const START = "<!-- x402-full-tool-list:start -->";
const END = "<!-- x402-full-tool-list:end -->";
const EX_START = "<!-- compliance-flagship-examples:start -->";
const EX_END = "<!-- compliance-flagship-examples:end -->";
const exampleBlock = [
  EX_START,
  "",
  "## Compliance flagship call examples",
  "",
  "Copy-paste HTTP and MCP calls for the live compliance endpoints. Preview is free and not charged. The paid URL returns HTTP 402 until the x402/MPP payment is attached. MCP unpaid tools/call returns PaymentRequired; retry with params._meta[\"x402/payment\"].",
  "",
  "### EU VAT (vat-check; marketing name eu-vat-number-validation-api)",
  "",
  "```",
  "curl -sS \"https://sipiteno.com/api/x402/vat-check-preview?vat=IE6388047V\"",
  "curl -sS -D - \"https://sipiteno.com/api/x402/vat-check?vat=IE6388047V\"",
  "```",
  "",
  "```json",
  "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"vat_check\",\"arguments\":{\"vat\":\"IE6388047V\"}}}",
  "```",
  "",
  "### Sanctions name screen (sanctions-screen)",
  "",
  "```",
  "curl -sS \"https://sipiteno.com/api/x402/sanctions-screen-preview?name=Viktor%20Bout&type=individual\"",
  "curl -sS -D - \"https://sipiteno.com/api/x402/sanctions-screen?name=Viktor%20Bout&type=individual\"",
  "```",
  "",
  "```json",
  "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"sanctions_screen\",\"arguments\":{\"name\":\"Viktor Bout\",\"type\":\"individual\"}}}",
  "```",
  "",
  "### Vendor legal audit (vendor-legal-audit)",
  "",
  "```",
  "curl -sS \"https://sipiteno.com/api/x402/vendor-legal-audit-preview?domain=stripe.com\"",
  "curl -sS -D - \"https://sipiteno.com/api/x402/vendor-legal-audit?domain=stripe.com\"",
  "```",
  "",
  "```json",
  "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"vendor_legal_audit\",\"arguments\":{\"domain\":\"stripe.com\"}}}",
  "```",
  "",
  EX_END,
  "",
].join("\n");
const full = [START, "", `## x402 tools: full list (${F.count} paid tools)`, "", `Pay per call in USDC on Base, ${RANGE} per call. Links go to the tool page where one exists, otherwise the catalog; endpoint and free-preview URLs are in the x402 manifest and OpenAPI.`, ""];
for (const t of [...F.tools].sort((a, b) => a.slug.localeCompare(b.slug))) {
  full.push(`- [${t.name}](${link(t)}) (${t.slug}): ${t.price} per call`);
}
full.push("", END, "");
for (const file of ["llms-full.txt", "public/llms-full.txt"]) {
  if (!existsSync(file)) continue;
  let s = readFileSync(file, "utf8");
  const i = s.indexOf(START), j = s.indexOf(END);
  if (i !== -1 && j !== -1) s = s.slice(0, i) + s.slice(j + END.length).replace(/^\n+/, "");
  const ei = s.indexOf(EX_START), ej = s.indexOf(EX_END);
  if (ei !== -1 && ej !== -1) s = s.slice(0, ei) + s.slice(ej + EX_END.length).replace(/^\n+/, "");
  s = s.replace(/\s*$/, "\n\n") + exampleBlock + full.join("\n");
  writeFileSync(file, s);
}
console.log(`llms: short ${Buffer.byteLength(short)} bytes, ${F.count} tools, ${top.length} core tools`);
