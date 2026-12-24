import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeDomain,
  validateQuery,
  htmlToPlainText,
  extractPolicyLinks,
  analyzeLegalClauses,
  vendorLegalAuditTool,
  serveVendorLegalPreview,
  _clearPreviewCache,
} from "../api/_lib/x402tools/vendor-legal-audit.mjs";
import toolHandler, { TOOLS } from "../api/x402/[tool].mjs";
import { PAID } from "../api/mcp-x402.mjs";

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
const PRIVATE_LOOKUP = async () => [{ address: "127.0.0.1", family: 4 }];

const RISKY_TERMS_HTML = `
<html><body>
<h1>Terms of Service</h1>
<p>By using our service, you agree that we may train and improve our AI models using customer data and user content you submit.</p>
<p>Your subscription will automatically renew for successive 12-month periods unless you provide written notice at least 60 days prior to renewal.</p>
<p>We may modify these terms at any time in our sole discretion without prior notice.</p>
<p>All disputes are subject to binding arbitration and you waive any right to participate in a class action.</p>
<p>Our aggregate liability shall not exceed the greater of $100 or the fees paid in the prior 12 months.</p>
<p>We may sell your personal information to third parties and advertisers.</p>
<p>You agree to indemnify and defend and hold harmless the vendor from all claims.</p>
<p>This agreement is governed by the laws of the State of Delaware.</p>
</body></html>
`;

const SAFE_PRIVACY_HTML = `
<html><body>
<h1>Privacy Policy &amp; DPA</h1>
<p>We do not use or train AI or machine learning models on customer data.</p>
<p>You have the right to delete your personal information and request erasure at any time under GDPR and CCPA. Our Data Processing Addendum (DPA) and SOC 2 Type II and ISO 27001 reports are available on request.</p>
<p>We maintain a public list of subprocessors and third-party service providers.</p>
<p>This policy is governed by the laws of Ireland.</p>
</body></html>
`;

const HOME_HTML = `
<html><body>
<footer>
  <a href="/terms">Terms of Service</a>
  <a href="/privacy">Privacy Policy</a>
  <a href="https://evil.example.org/terms">External Terms</a>
</footer>
</body></html>
`;

function makeMockFetch(routes) {
  return async (url) => {
    const u = String(url);
    const hit = routes[u];
    if (!hit) return new Response("Not Found", { status: 404, headers: { "content-type": "text/html" } });
    return new Response(hit.body, {
      status: hit.status ?? 200,
      headers: { "content-type": hit.contentType ?? "text/html; charset=utf-8" },
    });
  };
}

await test("normalizeDomain rejects private/local/invalid domains", () => {
  assert.equal(normalizeDomain("stripe.com"), "stripe.com");
  assert.equal(normalizeDomain("https://docs.stripe.com/legal"), "docs.stripe.com");
  assert.equal(normalizeDomain("localhost"), null);
  assert.equal(normalizeDomain("foo.internal"), null);
  assert.equal(normalizeDomain("127.0.0.1"), null);
  assert.equal(normalizeDomain("bad host.com"), null);
});

await test("validateQuery enforces public http(s) URLs & rejects SSRF inputs", () => {
  assert.equal(validateQuery({}).ok, false);
  assert.equal(validateQuery({ url: "http://127.0.0.1/terms" }).ok, false);
  assert.equal(validateQuery({ url: "http://169.254.169.254/latest/meta-data" }).ok, false);
  assert.equal(validateQuery({ url: "https://user:pass@example.com/terms" }).ok, false);
  assert.equal(validateQuery({ url: "https://example.com:8443/terms" }).ok, false);
  assert.equal(validateQuery({ url: "file:///etc/passwd" }).ok, false);
  const okDom = validateQuery({ domain: "example.com" });
  assert.equal(okDom.ok, true);
  assert.equal(okDom.value.mode, "domain");
  const okUrl = validateQuery({ url: "https://example.com/terms", include_quotes: "false" });
  assert.equal(okUrl.ok, true);
  assert.equal(okUrl.value.includeQuotes, false);
});

await test("extractPolicyLinks finds same-domain policy links and ignores external domains", () => {
  const links = extractPolicyLinks(HOME_HTML, "https://example.com", "example.com");
  assert.equal(links.length, 2);
  assert.deepEqual(links.map((l) => l.url), ["https://example.com/terms", "https://example.com/privacy"]);
});

await test("analyzeLegalClauses flags high-risk vendor ToS accurately with quoted evidence", () => {
  const text = htmlToPlainText(RISKY_TERMS_HTML);
  const a = analyzeLegalClauses(text, true);
  assert.equal(a.verdict, "HIGH_RISK_HOLD");
  assert.ok(a.riskScore >= 65, `expected riskScore >= 65, got ${a.riskScore}`);
  assert.equal(a.safetyScore, 100 - a.riskScore);
  assert.ok(a.redFlags.includes("ai_model_training"));
  assert.ok(a.redFlags.includes("auto_renewal_lockin"));
  assert.ok(a.redFlags.includes("unilateral_changes"));
  assert.ok(a.redFlags.includes("binding_arbitration"));
  assert.ok(a.redFlags.includes("subprocessors_third_party"));
  assert.ok(a.redFlags.includes("indemnification"));
  const gov = a.clauses.find((c) => c.id === "governing_law");
  assert.ok(gov.detected && gov.summary.includes("Delaware"));
  const ai = a.clauses.find((c) => c.id === "ai_model_training");
  assert.ok(ai.evidence && ai.evidence.toLowerCase().includes("train"));
});

await test("analyzeLegalClauses scores privacy-friendly vendor LOW_RISK with compliance badges", () => {
  const text = htmlToPlainText(SAFE_PRIVACY_HTML);
  const a = analyzeLegalClauses(text, false);
  assert.equal(a.verdict, "ALLOW_LOW_RISK");
  assert.ok(a.riskScore <= 30, `expected riskScore <= 30, got ${a.riskScore}`);
  assert.ok(a.complianceBadges.includes("GDPR"));
  assert.ok(a.complianceBadges.includes("DPA"));
  assert.ok(a.complianceBadges.includes("SOC 2"));
  assert.ok(a.complianceBadges.includes("ISO 27001"));
  const ai = a.clauses.find((c) => c.id === "ai_model_training");
  assert.equal(ai.direction, "positive");
  assert.equal(ai.evidence, null); // include_quotes=false
});

await test("vendorLegalAuditTool.run auto-discovers policies & produces deterministic SHA-256 fingerprint", async () => {
  const fetchImpl = makeMockFetch({
    "https://example.com/robots.txt": { status: 200, body: "User-agent: *\nAllow: /", contentType: "text/plain" },
    "https://example.com": { status: 200, body: HOME_HTML },
    "https://example.com/terms": { status: 200, body: RISKY_TERMS_HTML },
    "https://example.com/privacy": { status: 200, body: SAFE_PRIVACY_HTML },
  });
  const out1 = await vendorLegalAuditTool.run({ domain: "example.com" }, { fetch: fetchImpl, lookup: PUBLIC_LOOKUP });
  const out2 = await vendorLegalAuditTool.run({ domain: "example.com" }, { fetch: fetchImpl, lookup: PUBLIC_LOOKUP });
  assert.equal(out1.ok, true);
  assert.equal(out1.result.discovered_policies.length, 2);
  assert.equal(out1.result.policy_fingerprint.length, 64);
  assert.equal(out1.result.policy_fingerprint, out2.result.policy_fingerprint);
});

await test("vendorLegalAuditTool.run fails closed (HTTP 424, zero charge) when unreachable or DNS resolves private IP", async () => {
  const emptyFetch = makeMockFetch({});
  const out404 = await vendorLegalAuditTool.run({ domain: "example.com" }, { fetch: emptyFetch, lookup: PUBLIC_LOOKUP });
  assert.equal(out404.ok, false);
  assert.equal(out404.status, 424);

  const outSsrf = await vendorLegalAuditTool.run({ domain: "example.com" }, { fetch: emptyFetch, lookup: PRIVATE_LOOKUP });
  assert.equal(outSsrf.ok, false);
  assert.equal(outSsrf.status, 424);
});

await test("serveVendorLegalPreview returns HTTP 200 free preview with charged=false and caches 60s", async () => {
  _clearPreviewCache();
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    return makeMockFetch({
      "https://example.com/terms": { status: 200, body: RISKY_TERMS_HTML },
    })(url);
  };
  const r1 = mockRes();
  await serveVendorLegalPreview({ query: { url: "https://example.com/terms" } }, r1, { fetch: fetchImpl, lookup: PUBLIC_LOOKUP });
  assert.equal(r1.statusCode, 200);
  assert.equal(r1._body.preview, true);
  assert.equal(r1._body.charged, false);
  assert.equal(r1._body.price_usd, "0.03");
  const callsAfterFirst = calls;

  const r2 = mockRes();
  await serveVendorLegalPreview({ query: { url: "https://example.com/terms" } }, r2, { fetch: fetchImpl, lookup: PUBLIC_LOOKUP });
  assert.equal(r2.statusCode, 200);
  assert.equal(r2._body.cached, true);
  assert.equal(calls, callsAfterFirst);
});

await test("HTTP router returns x402 v2 402 Payment Required with PAYMENT-REQUIRED header & MCP PAID registry includes tool", async () => {
  assert.ok(TOOLS["vendor-legal-audit"], "vendor-legal-audit registered in TOOLS");
  assert.ok(PAID.some((p) => p.slug === "vendor-legal-audit"), "vendor-legal-audit auto-exposed in MCP PAID registry");

  const req = {
    method: "GET",
    url: "/api/x402/vendor-legal-audit?domain=example.com",
    query: { tool: "vendor-legal-audit", domain: "example.com" },
    headers: { host: "sipiteno.com" },
  };
  process.env.SIPI_X402_PAY_TO_WALLET = process.env.SIPI_X402_PAY_TO_WALLET || "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
  const res = mockRes();
  await toolHandler(req, res);
  assert.equal(res.statusCode, 402);
  assert.ok(res.getHeader("payment-required"), "PAYMENT-REQUIRED header present on 402");
  const pr = JSON.parse(Buffer.from(String(res.getHeader("payment-required")), "base64").toString("utf8"));
  assert.equal(pr.x402Version, 2);
  assert.ok(Array.isArray(pr.accepts) && pr.accepts.length >= 2, "Dual-rail Base + BSC accepts present");
});

await test("All 3 Dream-Customer SEO pages exist, contain valid JSON-LD and canonical URLs", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const pages = [
    ["public/vendor-legal-risk-api-for-ai-agents.html", "https://sipiteno.com/vendor-legal-risk-api-for-ai-agents"],
    ["public/termscout-alternative-for-ai-agents.html", "https://sipiteno.com/termscout-alternative-for-ai-agents"],
    ["public/x402-vs-stripe-mpp-for-api-sellers.html", "https://sipiteno.com/x402-vs-stripe-mpp-for-api-sellers"],
  ];
  for (const [rel, canonical] of pages) {
    const html = fs.readFileSync(path.join(root, rel), "utf8");
    assert.ok(html.includes(`rel="canonical" href="${canonical}"`), `canonical check failed for ${rel}`);
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(m, `JSON-LD missing in ${rel}`);
    const parsed = JSON.parse(m[1]);
    assert.equal(parsed["@context"], "https://schema.org");
  }
});


await test("extractPolicyLinks rejects non-legal paths (how-tos, /auth, code-security) and supports redirected apex", async () => {
  const noisyHtml = `
    <html><body>
      <a href="https://docs.example.com/en/copilot/how-tos/customize">Customize Copilot</a>
      <a href="/auth">Auth security and compliance</a>
      <a href="/security/advanced-security/code-security">Code Security</a>
      <a href="/customer-stories/acme">Terms story</a>
      <a href="https://www.example-brand.com/security">Security</a>
      <a href="https://evil.other.org/terms">Evil Terms</a>
    </body></html>
  `;
  const links = extractPolicyLinks(noisyHtml, "https://www.example-brand.com/", "example.so", "example-brand.com");
  assert.equal(links.length, 1, "Only redirected brand /security should match");
  assert.equal(links[0].kind, "security");
  assert.equal(links[0].url, "https://www.example-brand.com/security");
});

await test("runVendorLegalAudit balances kinds (terms + privacy) instead of returning duplicate terms", async () => {
  const mockFetch = makeMockFetch({
    "https://dup.example/robots.txt": { status: 404, body: "" },
    "https://dup.example/": {
      status: 200,
      body: `<html><body><h1>Dup Example B2B SaaS Platform</h1><p>Enterprise workflow automation and developer APIs for modern engineering teams around the world with SOC 2 compliance and uptime guarantees.</p><footer><a href="/terms">Terms of Service</a><a href="/legal/terms">Legal Terms</a><a href="/privacypolicy">Privacy Policy</a></footer></body></html>`,
    },
    "https://dup.example/terms": { status: 200, body: RISKY_TERMS_HTML },
    "https://dup.example/legal/terms": { status: 200, body: RISKY_TERMS_HTML + "<p>Duplicate legal terms copy.</p>" },
    "https://dup.example/privacypolicy": { status: 200, body: SAFE_PRIVACY_HTML },
  });
  _clearPreviewCache();
  const req = { query: { domain: "dup.example" } };
  const res = mockRes();
  await serveVendorLegalPreview(req, res, { fetch: mockFetch, lookup: PUBLIC_LOOKUP });
  assert.equal(res.statusCode, 200);
  assert.equal(res._body.summary.policies_discovered, 2);
  assert.ok(res._body.summary.policy_urls.some((u) => u.endsWith("/terms")), "Must include terms");
  assert.ok(res._body.summary.policy_urls.some((u) => u.endsWith("/privacypolicy")), "Must include privacy");
});

await test("vercel.json exposes Access-Control-Allow-Origin: * on public discovery manifests after /(.*)", async () => {
  const vj = JSON.parse(fs.readFileSync(path.resolve("vercel.json"), "utf8"));
  const headers = vj.headers || [];
  const catchAllIdx = headers.findIndex((h) => h.source === "/(.*)");
  const wkIdx = headers.findIndex((h) => h.source === "/.well-known/(.*)");
  const oaIdx = headers.findIndex((h) => h.source.includes("openapi\\.json") && h.source.includes("llms\\.txt"));
  assert.ok(catchAllIdx >= 0 && wkIdx > catchAllIdx && oaIdx > catchAllIdx, "Discovery CORS rules must appear after /(.*)");
  for (const i of [wkIdx, oaIdx]) {
    const acao = headers[i].headers.find((x) => x.key === "Access-Control-Allow-Origin");
    assert.equal(acao?.value, "*", `Expected ACAO * on ${headers[i].source}`);
  }
});

await test("public/llms.txt features vendor-legal-audit and its Dream-Customer SEO landing page", async () => {
  const llms = fs.readFileSync(path.resolve("public/llms.txt"), "utf8");
  assert.ok(llms.includes("Vendor Legal"), "llms.txt must mention Vendor Legal tool");
  assert.ok(llms.includes("vendor-legal-risk-api-for-ai-agents"), "llms.txt must mention vendor-legal-risk-api-for-ai-agents");
});

await test("paid-path run() keeps domain discovery when given the validated value object", async () => {
  const fetchImpl = makeMockFetch({
    "https://example.com/robots.txt": { status: 200, body: "User-agent: *\nAllow: /", contentType: "text/plain" },
    "https://example.com": { status: 200, body: HOME_HTML },
    "https://example.com/terms": { status: 200, body: RISKY_TERMS_HTML },
    "https://example.com/privacy": { status: 200, body: SAFE_PRIVACY_HTML },
  });
  const validated = validateQuery({ domain: "example.com", include_quotes: "false" });
  assert.equal(validated.ok, true);
  const out = await vendorLegalAuditTool.run(validated.value, { fetch: fetchImpl, lookup: PUBLIC_LOOKUP });
  assert.equal(out.ok, true);
  assert.equal(out.result.mode, "domain");
  assert.ok(out.result.discovered_policies.length >= 2);
  const forged = validateQuery({
    mode: "url",
    origin: "http://127.0.0.1",
    domain: "example.com",
    url: "http://127.0.0.1/terms",
    includeQuotes: true,
  });
  assert.equal(forged.ok, false);
  const ai = out.result.clauses.find((c) => c.id === "ai_model_training" || c.id === "ai_training");
  if (ai) assert.equal(ai.evidence, null);
});

console.log(`ALL ${passed}/15 TESTS PASSED`);
