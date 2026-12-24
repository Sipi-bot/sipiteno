// Wave 2 paid endpoints: unit, SSRF, fail-closed, 402 dual-rail + MPP, registration, SEO, paycheck.
// Run: node tests-x402/test-wave2-endpoints.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parsePublicUrl, cleanDomain, isPrivateIp } from "../api/_lib/x402tools/clones-shared.mjs";
import { securityTxtAuditTool, parseSecurityTxt, auditSecurityTxt } from "../api/_lib/x402tools/security-txt-audit.mjs";
import { privacyPolicyGdprGapTool, auditPolicyText } from "../api/_lib/x402tools/privacy-policy-gdpr-gap.mjs";
import { saasPricingPageExtractTool, extractPlans, findPrices } from "../api/_lib/x402tools/saas-pricing-page-extract.mjs";
import { pypiLicenseAuditTool, classifyLicense, parseRequirement, markerApplies, normalizeName, licenseOfInfo } from "../api/_lib/x402tools/pypi-license-audit.mjs";
import { openapiAgentReadinessAuditTool, auditSpec, parseSpec } from "../api/_lib/x402tools/openapi-agent-readiness-audit.mjs";
import toolHandler, { TOOLS } from "../api/x402/[tool].mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import { SLICES } from "../api/_lib/mcp-slices.mjs";

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS ${passed}: ${name}`);
}

function mockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  const res = {
    get statusCode() { return statusCode; },
    set statusCode(v) { statusCode = v; },
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    status(c) { statusCode = c; return res; },
    json(b) { body = b; return res; },
    send(b) { body = b; return res; },
    end(b) { if (b !== undefined) body = b; return res; },
    _headers: headers,
    get _body() { return body; },
  };
  return res;
}

const PUBLIC_LOOKUP = async () => [{ address: "93.184.216.34", family: 4 }];
const PRIVATE_LOOKUP = async () => [{ address: "10.0.0.5", family: 4 }];
const html = (body, o = {}) => new Response(body, { status: o.status ?? 200, headers: { "content-type": o.ct ?? "text/html; charset=utf-8", ...(o.headers || {}) } });
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
const WAVE2 = [
  securityTxtAuditTool,
  privacyPolicyGdprGapTool,
  saasPricingPageExtractTool,
  pypiLicenseAuditTool,
  openapiAgentReadinessAuditTool,
];

await test("shared URL/domain validation blocks private, credentialed, odd ports and non-http schemes", () => {
  assert.equal(cleanDomain("https://Example.COM/x"), "example.com");
  assert.equal(cleanDomain("127.0.0.1"), null);
  assert.equal(cleanDomain("db.internal"), null);
  for (const bad of ["http://localhost/", "http://10.0.0.1/", "http://[::1]/", "https://example.com:8443/", "https://u:p@example.com/", "file:///etc/passwd", "http://169.254.169.254/latest"]) {
    assert.equal(parsePublicUrl(bad).ok, false, bad);
  }
  assert.equal(parsePublicUrl("example.com").ok, true);
  for (const ip of ["::ffff:7f00:1", "::ffff:127.0.0.1", "64:ff9b::7f00:1"]) assert.equal(isPrivateIp(ip), true, ip);
});

await test("five Wave 2 tools are registered in HTTP TOOLS, MCP PAID, and the right slices", () => {
  for (const tool of WAVE2) {
    assert.ok(TOOLS[tool.slug], tool.slug + " HTTP");
    assert.equal(TOOLS[tool.slug].priceAtomic, tool.priceAtomic);
    assert.ok(tool.exampleQuery, tool.slug + " exampleQuery");
    assert.ok(tool.outputSchema && tool.outputSchema.required, tool.slug + " outputSchema");
    const mcpName = tool.slug.replace(/-/g, "_");
    assert.ok(PAID.some((p) => p.slug === tool.slug || p.name === mcpName), tool.slug + " MCP PAID");
    assert.ok(toolList().some((t) => t.name === mcpName), tool.slug + " MCP tools/list");
  }
  assert.equal(PAID.length, 673);
  assert.equal(toolList().length, 674);
  assert.ok(SLICES.osint.tools.includes("saas_pricing_page_extract"));
  assert.ok(SLICES.compliance.tools.includes("privacy_policy_gdpr_gap"));
  assert.ok(SLICES.compliance.tools.includes("pypi_license_audit"));
  assert.ok(SLICES.compliance.tools.includes("security_txt_audit"));
  assert.ok(SLICES.legal.tools.includes("privacy_policy_gdpr_gap"));
  assert.ok(SLICES.security.tools.includes("security_txt_audit"));
  assert.ok(SLICES.security.tools.includes("pypi_license_audit"));
  assert.ok(SLICES.security.tools.includes("openapi_agent_readiness_audit"));
});

await test("unpaid HTTP calls return x402 v2 402 with dual-rail prices and MPP", async () => {
  process.env.SIPI_X402_PAY_TO_WALLET = process.env.SIPI_X402_PAY_TO_WALLET || "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
  const cases = [
    ["security-txt-audit", { domain: "google.com" }, "20000", "20000000000000000"],
    ["privacy-policy-gdpr-gap", { url: "https://www.mozilla.org/en-US/privacy/" }, "30000", "30000000000000000"],
    ["saas-pricing-page-extract", { url: "https://github.com/pricing" }, "30000", "30000000000000000"],
    ["pypi-license-audit", { package: "requests" }, "30000", "30000000000000000"],
    ["openapi-agent-readiness-audit", { url: "https://petstore3.swagger.io/api/v3/openapi.json" }, "30000", "30000000000000000"],
  ];
  for (const [slug, query, base, bsc] of cases) {
    const res = mockRes();
    await toolHandler({ method: "GET", url: "/api/x402/" + slug, query: { tool: slug, ...query }, headers: { host: "sipiteno.com" } }, res);
    assert.equal(res.statusCode, 402, slug + " unpaid");
    const pr = JSON.parse(Buffer.from(String(res.getHeader("payment-required")), "base64").toString("utf8"));
    assert.equal(pr.x402Version, 2);
    assert.equal(pr.accepts[0].amount, base);
    assert.equal(pr.accepts[1].amount, bsc);
    assert.equal(pr.accepts[0].network, "eip155:8453");
    assert.equal(pr.accepts[1].network, "eip155:56");
    assert.ok(res._body && res._body.extensions && res._body.extensions.bazaar && res._body.extensions.bazaar.info.input, slug + " bazaar input");
    assert.ok(res._body.extensions.bazaar.info.output, slug + " bazaar output");
  }
  process.env.TEMPO_RAIL = "on";
  const mppRes = mockRes();
  await toolHandler({ method: "GET", url: "/api/x402/security-txt-audit", query: { tool: "security-txt-audit", domain: "google.com" }, headers: { host: "sipiteno.com" } }, mppRes);
  assert.equal(mppRes.statusCode, 402);
  assert.ok(mppRes._body && mppRes._body.mpp && mppRes._body.mpp.network === "tempo:4217", "MPP Tempo challenge present when TEMPO_RAIL=on");
  assert.ok(String(mppRes.getHeader("www-authenticate") || "").includes("Payment"), "WWW-Authenticate Payment");
  delete process.env.TEMPO_RAIL;
});

await test("invalid input is rejected by validate and SSRF targets fail closed", async () => {
  for (const tool of WAVE2) {
    const missing = tool.validate({});
    if (tool.slug === "openapi-agent-readiness-audit") assert.equal(missing.ok, false);
    else assert.equal(missing.ok, false, tool.slug);
  }
  assert.equal(securityTxtAuditTool.validate({ domain: "localhost" }).ok, false);
  assert.equal(privacyPolicyGdprGapTool.validate({ url: "http://169.254.169.254/latest/meta-data" }).ok, false);
  assert.equal(saasPricingPageExtractTool.validate({ url: "http://10.0.0.1/" }).ok, false);
  assert.equal(pypiLicenseAuditTool.validate({ package: "../../etc" }).ok, false);
  assert.equal(openapiAgentReadinessAuditTool.validate({ url: "https://example.com:8443/openapi.json" }).ok, false);
});

const GOOD_TXT = "Contact: mailto:security@example.com\nContact: https://example.com/report\nExpires: 2027-06-01T00:00:00Z\nPolicy: https://example.com/policy\nPreferred-Languages: en\n";
await test("security-txt-audit parses, scores, treats missing file as completed audit, and fails closed", async () => {
  const p = parseSecurityTxt("# comment\n-----BEGIN PGP SIGNED MESSAGE-----\n" + GOOD_TXT);
  assert.equal(p.fields.contact.length, 2);
  assert.equal(p.signed, true);
  const valid = auditSecurityTxt(GOOD_TXT.replace("Z\n", "z\n"), { finalUrl: "https://example.com/.well-known/security.txt", contentType: "text/plain; charset=utf-8", now: new Date("2026-12-23") });
  assert.equal(valid.verdict, "valid");
  const expired = auditSecurityTxt(GOOD_TXT.replace("2027-06-01", "2025-01-01"), { contentType: "text/plain", now: new Date("2026-12-23") });
  assert.equal(expired.verdict, "needs_fix");
  assert.ok(expired.issues.includes("expired"));
  const html404 = auditSecurityTxt("<!doctype html><html><body>Not found</body></html>", { contentType: "text/html" });
  assert.equal(html404.verdict, "invalid");

  const missing = await securityTxtAuditTool.run({ domain: "example.com" }, { lookup: PUBLIC_LOOKUP, fetch: async () => html("nope", { status: 404 }) });
  assert.equal(missing.ok, true);
  assert.equal(missing.result.present, false);
  assert.equal(missing.result.verdict, "missing");

  const down = await securityTxtAuditTool.run({ domain: "example.com" }, { lookup: PUBLIC_LOOKUP, fetch: async () => { throw new Error("ECONNRESET"); } });
  assert.equal(down.ok, false);
  assert.equal(down.status, 424);

  const blocked = await securityTxtAuditTool.run({ domain: "example.com" }, { lookup: PRIVATE_LOOKUP, fetch: async () => html(GOOD_TXT) });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 400);
  assert.equal(blocked.error, "host_not_allowed");

  const fetchMock = async (u) => String(u).includes("internal") ? html(GOOD_TXT) : new Response(null, { status: 302, headers: { location: "http://internal.example/" } });
  const lookup = async (h) => [{ address: String(h).startsWith("internal") ? "192.168.1.2" : "93.184.216.34", family: 4 }];
  const redir = await securityTxtAuditTool.run({ domain: "example.com" }, { lookup, fetch: fetchMock });
  assert.equal(redir.ok, false);
  assert.ok([400, 424].includes(redir.status));
});

const FULL_POLICY = "<html><body><h1>Privacy Policy</h1><p>Data controller: Example Ltd. Contact us at privacy@example.com. Our Data Protection Officer can be reached there.</p><p>We explain the purposes of processing and the personal data we collect. The legal basis is legitimate interests or performance of a contract.</p><p>We share data with service providers and subprocessors. International transfers outside the EEA use Standard Contractual Clauses.</p><p>Retention: we retain data for 24 months.</p><p>You have the right of access, right to rectification, right to erasure, right to restrict processing, right to object, data portability and the right to withdraw consent. You may lodge a complaint with a supervisory authority.</p><p>California residents: right to know, right to delete, Do Not Sell or Share, and we will not discriminate.</p><p>Categories of personal information.</p><p>This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. This statement explains how we handle personal data of visitors and customers in plain language. </p></body></html>";
await test("privacy-policy-gdpr-gap scores policies, discovers links, and fails closed", async () => {
  const full = auditPolicyText(FULL_POLICY.replace(/<[^>]+>/g, " "), "both");
  assert.equal(full.verdict, "complete", JSON.stringify(full.missing));
  const thin = auditPolicyText("We care about privacy. We collect personal information to provide the service.", "gdpr");
  assert.ok(thin.missing.includes("lawful_basis"));
  assert.ok(thin.critical_missing.includes("retention"));
  assert.equal(privacyPolicyGdprGapTool.validate({ url: "https://example.com", framework: "hipaa" }).ok, false);

  const fetchMock = async (u) => String(u).includes("/privacy") ? html(FULL_POLICY) : html('<html><body><a href="/privacy-policy">Privacy Policy</a></body></html>');
  const found = await privacyPolicyGdprGapTool.run({ url: "https://example.com/", framework: "both" }, { lookup: PUBLIC_LOOKUP, fetch: fetchMock });
  assert.equal(found.ok, true);
  assert.equal(found.result.discovered_from, "https://example.com/");
  assert.equal(found.result.verdict, "complete");

  const none = await privacyPolicyGdprGapTool.run({ url: "https://example.com/", framework: "both" }, { lookup: PUBLIC_LOOKUP, fetch: async () => html("<html><body>Hello world</body></html>") });
  assert.equal(none.ok, false);
  assert.equal(none.status, 422);

  const down = await privacyPolicyGdprGapTool.run({ url: "https://example.com/privacy", framework: "both" }, { lookup: PUBLIC_LOOKUP, fetch: async () => html("err", { status: 503 }) });
  assert.equal(down.status, 424);
});

const PRICING = '<html><head><title>Acme Pricing</title><script type="application/ld+json">{"@type":"Product","offers":[{"@type":"Offer","name":"Pro","price":"12","priceCurrency":"USD"}]}</script></head><body><div class="plan"><h3>Free</h3><span>$0</span></div><div class="plan"><h3>Pro</h3><span>$12</span><span>/month</span><span>per user</span></div><div class="plan"><h3>Business</h3><span>€1.234,50</span> / year</div><p>Save 20% with annual billing. Start your 14-day free trial. Enterprise: contact sales.</p><div aria-hidden="true"><span>$999</span>/month</div></body></html>';
await test("saas-pricing-page-extract reads plans, ignores aria-hidden, and fails closed", async () => {
  const x = extractPlans(PRICING);
  const got = x.plans.filter((p) => p.kind === "plan_price").map((p) => [p.plan, p.price, p.currency, p.period]);
  assert.ok(got.some((g) => g[0] === "Pro" && g[1] === 12 && g[2] === "USD" && g[3] === "month"), JSON.stringify(got));
  assert.ok(got.some((g) => g[0] === "Business" && g[1] === 1234.5 && g[2] === "EUR"), JSON.stringify(got));
  assert.ok(!x.plans.some((p) => p.price === 999), "aria-hidden price ignored");
  assert.equal(x.signals.free_trial, true);
  assert.equal(x.signals.trial_days, 14);
  const prices = findPrices("Only $1,299.00 per year or 1.099,00 €");
  assert.equal(prices[0].amount, 1299);
  assert.equal(prices[1].amount, 1099);

  const empty = await saasPricingPageExtractTool.run({ url: "https://example.com/pricing" }, { lookup: PUBLIC_LOOKUP, fetch: async () => html("<html><body><h1>Pricing</h1><p>Loading...</p></body></html>") });
  assert.equal(empty.status, 422);
  assert.equal(empty.error, "no_pricing_found");
  const pdf = await saasPricingPageExtractTool.run({ url: "https://example.com/pricing.pdf" }, { lookup: PUBLIC_LOOKUP, fetch: async () => html("%PDF", { ct: "application/pdf" }) });
  assert.equal(pdf.status, 422);
  const wall = await saasPricingPageExtractTool.run({ url: "https://example.com/pricing" }, { lookup: PUBLIC_LOOKUP, fetch: async () => html("<html><title>Attention Required</title>cf-chl captcha</html>") });
  assert.equal(wall.status, 424);
  const ok = await saasPricingPageExtractTool.run({ url: "https://example.com/pricing" }, { lookup: PUBLIC_LOOKUP, fetch: async () => html(PRICING) });
  assert.equal(ok.ok, true);
  assert.ok(ok.result.plans.length >= 2);
});

const PYPI_DB = {
  demo: { info: { name: "demo", version: "1.0.0", license_expression: "MIT", requires_dist: ["gpldep>=1", "middep", 'optdep; extra == "x"', "winonly; sys_platform == 'win32'"] } },
  middep: { info: { name: "middep", version: "2.0.0", license: "BSD-3-Clause", requires_dist: ["gpldep"] } },
  gpldep: { info: { name: "gpldep", version: "3.1.0", classifiers: ["License :: OSI Approved :: GNU General Public License v3 (GPLv3)"] } },
};
const pypiFetch = async (u) => { const m = String(u).match(/pypi\.org\/pypi\/([^/]+)/); const d = m && PYPI_DB[m[1]]; return d ? json(d) : json({}, 404); };
await test("pypi-license-audit classifies licenses, walks the runtime tree, and fails closed", async () => {
  assert.equal(classifyLicense("MIT").category, "permissive");
  assert.equal(classifyLicense("Apache Software License").category, "permissive");
  assert.equal(classifyLicense("GNU General Public License v3 (GPLv3)").category, "strong-copyleft");
  assert.equal(classifyLicense("MPL-2.0").category, "weak-copyleft");
  assert.equal(classifyLicense("AGPL-3.0-or-later").category, "network-copyleft");
  assert.equal(classifyLicense("GPL-3.0 OR MIT").category, "permissive");
  assert.equal(classifyLicense("GPL-3.0 AND MIT").category, "strong-copyleft");
  assert.equal(parseRequirement('pytest>=7; extra == "dev"'), null);
  const r = parseRequirement("typing-extensions>=4; python_version < '3.11'");
  assert.equal(r.name, "typing-extensions");
  const env = { python_version: "3.12", sys_platform: "linux", os_name: "posix" };
  assert.equal(markerApplies(r.marker, env), false);
  assert.equal(normalizeName("Zope.Interface_x"), "zope-interface-x");
  assert.equal(licenseOfInfo({ license_expression: "MIT", license: "GPL" }).source, "license_expression");

  const fail = await pypiLicenseAuditTool.run({ package: "demo", version: "latest", depth: "runtime", policy: "no-strong-copyleft", python_version: "3.12" }, { fetch: pypiFetch });
  assert.equal(fail.ok, true);
  assert.equal(fail.result.verdict, "fail");
  assert.deepEqual(fail.result.packages.map((p) => p.name).sort(), ["demo", "gpldep", "middep"]);
  const pass = await pypiLicenseAuditTool.run({ package: "demo", version: "latest", depth: "runtime", policy: "allow-copyleft", python_version: "3.12" }, { fetch: pypiFetch });
  assert.equal(pass.result.verdict, "pass");
  const missing = await pypiLicenseAuditTool.run({ package: "nope-not-real", version: "latest", depth: "runtime", policy: "no-strong-copyleft", python_version: "3.12" }, { fetch: pypiFetch });
  assert.equal(missing.status, 404);
  const down = await pypiLicenseAuditTool.run({ package: "demo", version: "latest", depth: "runtime", policy: "no-strong-copyleft", python_version: "3.12" }, { fetch: async () => json({}, 500) });
  assert.equal(down.status, 424);
  assert.equal(pypiLicenseAuditTool.validate({ package: "x", version: ">=1.0" }).ok, false);
});

const GOOD_SPEC = { openapi: "3.1.0", info: { title: "Good", version: "1" }, servers: [{ url: "https://api.example.com" }], security: [{ key: [] }], components: { securitySchemes: { key: { type: "apiKey", in: "header", name: "X-Key" } } }, paths: { "/items/{id}": { get: { operationId: "getItem", summary: "Get one item by id", parameters: [{ name: "id", in: "path", required: true, description: "Item id", schema: { type: "string" } }], responses: { 200: { description: "ok", content: { "application/json": { schema: { type: "object", properties: { id: { type: "string", description: "id" } } } } } }, 404: { description: "missing", content: { "application/json": { schema: { type: "object" } } } }, 429: { description: "slow down" } } } } } };
const BAD_SPEC = { openapi: "3.0.0", info: { title: "Bad", version: "1" }, paths: { "/a": { get: { parameters: [{ name: "q", in: "query" }], responses: { 200: { description: "ok" } } }, post: { responses: { 200: { description: "ok" } } } } } };
await test("openapi-agent-readiness-audit scores specs, parses YAML, and fails closed", async () => {
  const g = auditSpec(GOOD_SPEC);
  const b = auditSpec(BAD_SPEC);
  assert.equal(g.verdict, "agent_ready", JSON.stringify(g.breakdown));
  assert.ok(b.score < g.score);
  assert.equal(b.metrics.operation_id_pct, 0);
  const y = parseSpec("openapi: 3.0.3\ninfo:\n  title: Y\n  version: '1'\npaths: {}\n");
  assert.equal(y.format, "yaml");
  assert.equal(parseSpec("<html><body>hi</body></html>").error, "html_not_spec");
  const d = structuredClone(GOOD_SPEC);
  d.paths["/other"] = { get: structuredClone(GOOD_SPEC.paths["/items/{id}"].get) };
  assert.deepEqual(auditSpec(d).metrics.duplicate_operation_ids, ["getItem"]);

  const fetchMock = async (u) => String(u).endsWith("/openapi.json") ? html("no", { status: 404 }) : String(u).endsWith("/openapi.yaml") ? html("openapi: 3.0.3\ninfo: {title: Y, version: '1'}\npaths:\n  /a:\n    get:\n      operationId: a\n      summary: Get a thing\n      responses:\n        '200': {description: ok}\n", { ct: "application/yaml" }) : html("no", { status: 404 });
  const found = await openapiAgentReadinessAuditTool.run({ url: null, domain: "example.com" }, { lookup: PUBLIC_LOOKUP, fetch: fetchMock });
  assert.equal(found.ok, true);
  assert.equal(found.result.format, "yaml");

  const none = await openapiAgentReadinessAuditTool.run({ url: "https://example.com/openapi.json", domain: null }, { lookup: PUBLIC_LOOKUP, fetch: async () => html("<html>home</html>") });
  assert.equal(none.status, 422);
  const down = await openapiAgentReadinessAuditTool.run({ url: "https://example.com/openapi.json", domain: null }, { lookup: PUBLIC_LOOKUP, fetch: async () => { throw new Error("dns"); } });
  assert.equal(down.status, 424);
  const empty = await openapiAgentReadinessAuditTool.run({ url: "https://example.com/openapi.json", domain: null }, { lookup: PUBLIC_LOOKUP, fetch: async () => json({ openapi: "3.0.0", info: { title: "e", version: "1" }, paths: {} }) });
  assert.equal(empty.status, 422);
  assert.equal(empty.error, "spec_has_no_operations");
});

await test("Dream-Customer SEO page, sitemap, llms.txt, vercel rewrite, and paycheck.json", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const htmlPage = fs.readFileSync(path.join(root, "public/claude-mcp-skills-for-paid-mcp-servers.html"), "utf8");
  assert.equal(htmlPage.includes("\u2014"), false, "SEO page has an em dash");
  assert.ok(htmlPage.includes("<title>Claude MCP Skills for paid MCP servers | Sipiteno</title>"));
  assert.ok(htmlPage.includes('rel="canonical" href="https://sipiteno.com/claude-mcp-skills-for-paid-mcp-servers"'));
  assert.equal(/draft/i.test(htmlPage), false);
  const blocks = [...htmlPage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.ok(blocks.length >= 1);
  const parsed = JSON.parse(blocks[0][1]);
  const graph = parsed["@graph"] || [parsed];
  assert.ok(graph.some((n) => n["@type"] === "TechArticle"));
  assert.ok(graph.some((n) => n["@type"] === "FAQPage"));
  for (const href of ["/mcp", "/mcp/compliance", "/mcp/legal", "/mcp/security", "/SKILL.md", "/.well-known/mcp.json", "privacy-policy-gdpr-gap"]) {
    assert.ok(htmlPage.includes(href), "internal link " + href);
  }
  const sitemap = fs.readFileSync(path.join(root, "public/sitemap.xml"), "utf8");
  assert.ok(sitemap.includes("https://sipiteno.com/claude-mcp-skills-for-paid-mcp-servers"));
  const llms = fs.readFileSync(path.join(root, "public/llms.txt"), "utf8");
  assert.ok(llms.includes("claude-mcp-skills-for-paid-mcp-servers"));
  const vercel = fs.readFileSync(path.join(root, "vercel.json"), "utf8");
  assert.ok(vercel.includes('"/claude-mcp-skills-for-paid-mcp-servers"'));
  const paycheck = JSON.parse(fs.readFileSync(path.join(root, "public/.well-known/paycheck.json"), "utf8"));
  assert.deepEqual(paycheck.payTo, ["0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85"]);
  assert.equal(paycheck.requests["/api/x402/vendor-legal-audit"].query.domain, "stripe.com");
  assert.equal(paycheck.requests["/api/x402/vat-check"].query.vat, "IE6388047V");
  assert.equal(paycheck.requests["/api/x402/sanctions-screen"].query.name, "Viktor Bout");
  assert.ok(TOOLS["vendor-legal-audit"] && TOOLS["vat-check"] && TOOLS["sanctions-screen"]);
});

console.log(`\n${passed} passed`);
