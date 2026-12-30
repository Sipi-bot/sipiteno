// Regression tests for the 24 Dec 2026 evening API quality audit.
// Run: node tests-x402/test-audit-2026-12-24.mjs
import assert from "node:assert/strict";
import handler from "../api/x402/[tool].mjs";
import mcpHandler from "../api/mcp-x402.mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import catalogPreview from "../api/x402-preview.mjs";
import { csvPreflight } from "../api/_lib/x402tools/csv-preflight.mjs";
import { sanctionsScreenTool, buildIndex, screenName, _setCache } from "../api/_lib/x402tools/sanctions-screen.mjs";
import { serveGenericPreview } from "../api/_lib/x402tools/preview.mjs";
import { lookalikeDomainScanTool } from "../api/_lib/x402tools/lookalike-domain-scan.mjs";
import { validateQuery as validateVendorLegal } from "../api/_lib/x402tools/vendor-legal-audit.mjs";
import { fxRateTool } from "../api/_lib/x402tools/fx-rate.mjs";
import { adstxtAuditTool } from "../api/_lib/x402tools/adstxt-audit.mjs";
import { parseJsonObjectBody } from "../api/_lib/json-body.mjs";
import { transliterateToLatin } from "../api/_lib/transliterate.mjs";
import { readFileSync } from "node:fs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

async function call(slug, { method = "GET", query = {}, body, headers = {} } = {}) {
  const res = mkRes();
  await handler(
    { method, headers, query: { tool: slug, ...query }, body },
    res,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, fetch: async () => { throw new Error("no fetch"); } },
  );
  return res;
}

// --- P0-1 sanctions transliteration ---
ok(transliterateToLatin("Владимир Путин").toLowerCase().includes("vladimir"), "Russian Cyrillic transliterates Vladimir");
ok(/volodymyr|vladimir/i.test(transliterateToLatin("Володимир Путін")), "Ukrainian Cyrillic transliterates");

const putinRow = ["12345", "PUTIN, Vladimir Vladimirovich", "individual", "UKRAINE-EO13662", "", "", "", "", "", "", "", "DOB 07 Oct 1952"];
const index = buildIndex({
  sdn: [putinRow],
  alt: [
    ["12345", "aka", "strong", "Vladimir Putin", ""],
    ["12345", "aka", "strong", "Владимир Путин", ""],
  ],
  add: [],
  cprim: [],
  calt: [],
  cadd: [],
});
_setCache({
  at: Date.now(),
  index,
  lastModified: null,
  counts: { sdn: 1, consolidated: 0, names: 3 },
});

for (const name of ["Vladimir Putin", "Владимир Путин", "Владимир Владимирович Путин", "Володимир Путін"]) {
  const hits = screenName(index, { name, type: "individual", minScore: 0.88 });
  ok(hits.length > 0 && hits[0].score >= 0.88, `${name} matches OFAC Putin (score ${hits[0] && hits[0].score})`);
  const run = await sanctionsScreenTool.run({ name, type: "individual", country: null, birthYear: null, minScore: 0.88 }, { fetch: async () => { throw new Error("cache should be used"); } });
  ok(run.ok && run.result.verdict === "potential_match" && run.result.top_score >= 0.92, `${name} verdict potential_match`);
}

const thai = await sanctionsScreenTool.run({ name: "สมชาย ใจดี", type: "individual", country: null, birthYear: null, minScore: 0.88 }, { fetch: async () => { throw new Error("cache"); } });
ok(thai.ok && thai.result.verdict === "inconclusive" && thai.result.verdict !== "no_match" && /script/i.test(thai.result.warning || ""), "unsupported script returns inconclusive, never no_match");

const cached = await sanctionsScreenTool.run({ name: "Vladimir Putin", type: "individual", country: null, birthYear: null, minScore: 0.88 }, { fetch: async () => { throw new Error("should not download"); } });
ok(cached.ok && cached.result.lists.cache === "fresh", "parsed OFAC lists served from module memory cache");

// --- P1-1 unpaid explicit invalid input: 402 wall with param_check ---
// Contract chosen 30 Dec 2026 (CI fix test 402): directory and buyer harnesses
// require a 402 challenge, so unpaid invalid input is not a bare 400. The wall
// carries param_check.param_error, no fetch runs before payment, and invalid
// input is still rejected after settlement with no charge.
const bareVat = await call("vat-check");
ok(bareVat.code === 402, "bare GET /api/x402/vat-check still returns 402");
const barePage = await call("page-read");
ok(barePage.code === 402, "bare GET /api/x402/page-read still returns 402");
const emptyPost = await call("csv-preflight", { method: "POST", body: {}, headers: { "content-type": "application/json" } });
ok(emptyPost.code === 402, "POST csv-preflight empty {} still returns 402");
const noBodyPost = await call("injection-screen", { method: "POST", headers: { "content-type": "application/json" } });
ok(noBodyPost.code === 402, "POST injection-screen with no body still returns 402");

const badVat = await call("vat-check", { query: { vat: "INVALID" } });
ok(badVat.code === 402 && badVat.body.error === "Payment required" && typeof badVat.body.param_check?.param_error === "string" && badVat.body.param_check.param_error.length > 0, "?vat=INVALID returns 402 wall with param_check.param_error");
const ssrf = await call("page-read", { query: { url: "http://127.0.0.1/" } });
ok(ssrf.code === 402 && ssrf.body.error === "Payment required" && /host_not_allowed|invalid_url/.test(ssrf.body.param_check?.param_error || ""), "?url=127.0.0.1 returns 402 wall with param_check host_not_allowed/invalid_url");
const local = await call("page-read", { query: { domain: "localhost", url: "http://localhost/" } });
ok(local.code === 402 && typeof local.body.param_check?.param_error === "string" && local.body.param_check.param_error.length > 0, "localhost URL returns 402 wall with param_check.param_error");
const meta = await call("page-read", { query: { url: "http://169.254.169.254/" } });
ok(meta.code === 402 && meta.body.param_check?.param_error === "host_not_allowed", "metadata IP returns 402 wall with param_check host_not_allowed");
const fileUrl = await call("page-read", { query: { url: "file:///etc/passwd" } });
ok(fileUrl.code === 402 && typeof fileUrl.body.param_check?.param_error === "string" && fileUrl.body.param_check.param_error.length > 0, "file:// URL returns 402 wall with param_check.param_error");
const mapped = await call("page-read", { query: { url: "http://[::ffff:7f00:1]/" } });
ok(mapped.code === 402 && typeof mapped.body.param_check?.param_error === "string" && mapped.body.param_check.param_error.length > 0, "[::ffff:7f00:1] returns 402 wall with param_check.param_error");
ok(String(bareVat.h["access-control-expose-headers"] || "").includes("WWW-Authenticate"), "CORS exposes WWW-Authenticate");

// --- P1-2 csv delimiter + ragged_rows ---
const ragged = csvPreflight("name,amount,city\nAlice,10\nBob,20,NYC,extra\n");
ok(ragged.ok && ragged.result.delimiter === ",", "ragged comma CSV detected as comma, not semicolon");
ok(ragged.result.columns === 3, "ragged comma CSV keeps header column count");
ok((ragged.result.issues || []).some((x) => String(x).startsWith("ragged_rows")), "ragged_rows reported");

// --- P1-3 malformed JSON ---
const badJson = await call("csv-preflight", { method: "POST", body: "{not json", headers: { "content-type": "application/json" } });
ok(badJson.code === 400 && badJson.body && badJson.body.error === "invalid_json", "POST malformed JSON -> 400 structured JSON");
const previewBad = await call("csv-preflight-preview", { method: "POST", body: "{bad", headers: { "content-type": "application/json" } });
ok(previewBad.code === 400 && previewBad.body.error === "invalid_json", "preview malformed JSON -> 400");
ok(String(previewBad.h["cache-control"] || "").includes("no-store"), "preview error Cache-Control no-store");
const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
const apiCache = (vercel.headers || []).find((h) => h.source === "/api/(.*)");
const mcpCache = (vercel.headers || []).find((h) => h.source === "/mcp" && (h.headers || []).some((x) => x.key === "Cache-Control"));
ok(apiCache && apiCache.headers.some((x) => x.key === "Cache-Control" && /no-store/.test(x.value)), "vercel.json /api/(.*) Cache-Control is no-store");
ok(mcpCache && mcpCache.headers.some((x) => x.key === "Cache-Control" && /no-store/.test(x.value)), "vercel.json /mcp Cache-Control is no-store");

const throwingReq = {
  headers: { "content-length": "9" },
  get body() { throw new SyntaxError("Unexpected token"); },
};
const parsedThrow = await parseJsonObjectBody(throwingReq, { allowEmpty: true });
ok(parsedThrow.ok === false && parsedThrow.error === "invalid_json", "lazy req.body parse throw -> invalid_json");

async function mcp(body) {
  const res = mkRes();
  await mcpHandler({ method: "POST", headers: { "content-type": "application/json" }, body }, res);
  return res;
}
const mcpBad = await mcp("{not json");
ok(mcpBad.code === 400 && mcpBad.body.error.code === -32700 && String(mcpBad.h["content-type"] || "").includes("application/json"), "MCP malformed JSON -> -32700 JSON");
const mcpThrow = mkRes();
await mcpHandler({ method: "POST", headers: { "content-type": "application/json" }, get body() { throw new SyntaxError("bad"); } }, mcpThrow);
ok(mcpThrow.code === 400 && mcpThrow.body.error.code === -32700 && mcpThrow.body !== undefined, "MCP lazy body throw -> -32700 with JSON body");

// --- P1-4 preview error shape ---
const previewRes = mkRes();
await serveGenericPreview({
  slug: "demo-preview-error",
  params: { domain: { description: "domain" } },
  exampleQuery: { domain: "example.com" },
  validate: (q) => ({ ok: true, value: q }),
  run: async () => ({ ok: false, error: "dns_failed" }),
}, { headers: {}, query: { domain: "no-such-host.invalid" } }, previewRes);
ok(previewRes.code !== 200 && previewRes.body.ok === false && previewRes.body.error === "dns_failed" && previewRes.body.charged === false, "preview dns_failed is structured 4xx, not HTTP 200 bare string");
ok(typeof previewRes.body.result !== "string", "preview error result is not a bare string");
ok(String(previewRes.h["cache-control"] || "").includes("no-store"), "preview error sets Cache-Control no-store");

const preview404 = mkRes();
await serveGenericPreview({
  slug: "demo-not-found",
  params: { q: { description: "q" } },
  exampleQuery: { q: "x" },
  validate: (q) => ({ ok: true, value: q }),
  run: async () => ({ ok: false, status: 404, error: "company_not_found" }),
}, { headers: {}, query: { q: "nope" } }, preview404);
ok(preview404.code === 404 && preview404.body.error === "company_not_found" && preview404.body.ok === false, "preview company_not_found -> 404 structured JSON");

const previewHost = await call("page-read-preview", { query: { url: "http://127.0.0.1/" } });
ok(previewHost.code === 400 && previewHost.body.ok === false && previewHost.body.error === "host_not_allowed", "page-read preview SSRF -> 400 structured JSON");

// --- P1-8 discovery counts ---
ok(PAID.length >= 673, `PAID registry has not shrunk below 673 (got ${PAID.length})`);
ok(toolList().length === PAID.length + 1, `MCP tools = PAID + 1 (got ${toolList().length})`);
const cat = mkRes();
await catalogPreview({ method: "GET", headers: {}, query: {} }, cat);
ok(cat.body.count === PAID.length, "/api/x402-preview count matches PAID");

// --- P1-9 lookalike deadline ---
const slowFetch = async () => {
  await new Promise((r) => setTimeout(r, 30));
  return new Response(JSON.stringify({ Status: 3, Answer: [] }), { status: 200, headers: { "content-type": "application/dns-json" } });
};
const t0 = Date.now();
const look = await lookalikeDomainScanTool.run({ domain: "example.com", limit: 20 }, { fetch: slowFetch });
const elapsed = Date.now() - t0;
ok(look.ok && elapsed < 8000, `lookalike scan with 20 names finished in ${elapsed}ms`);
ok(look.result.permutations_checked > 0, "lookalike checked permutations concurrently");

const hangFetch = async () => new Promise(() => {});
const t1 = Date.now();
const hung = await lookalikeDomainScanTool.run({ domain: "example.com", limit: 20 }, { fetch: hangFetch });
const hungMs = Date.now() - t1;
ok(hungMs < 12000, `lookalike hang returns by deadline (${hungMs}ms)`);
ok(hung.ok === true || hung.error === "dns_lookup_failed", "lookalike hang returns partial or clean DNS failure");

// --- P2 ---
ok(validateVendorLegal({ domain: "exämple.com" }).ok === true, "vendor-legal-audit accepts IDN and punycodes");
ok(fxRateTool.validate({ from: "USD", to: "EUR", amount: "-5" }).ok === false, "fx-rate rejects negative amount");
ok(adstxtAuditTool.validate({ domain: "cnn.com", sellers: "2" }).error === "invalid_sellers", "adstxt sellers=2 -> invalid_sellers");
ok(adstxtAuditTool.validate({ domain: "cnn.com", sellers: "1" }).ok === true, "adstxt sellers=1 accepted");

const pricingCall = mkRes();
await mcpHandler({ method: "POST", headers: { "content-type": "application/json" }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_tools_pricing", arguments: {} } } }, pricingCall);
const pricingText = pricingCall.body && pricingCall.body.result && pricingCall.body.result.content && pricingCall.body.result.content[0].text;
const pricing = pricingText ? JSON.parse(pricingText) : {};
ok(Array.isArray(pricing.rails) && pricing.rails.some((r) => r.id === "bsc") && pricing.rails.some((r) => r.id === "mpp" && r.method === "tempo"), "MCP list_tools_pricing includes BSC and MPP tempo rails");
ok(Boolean(pricing.generated_at), "MCP pricing includes generated_at");

const oa = JSON.parse(readFileSync("public/openapi.json", "utf8"));
ok(oa.paths["/api/x402/list402"] && oa.paths["/api/x402/list402"].post, "openapi list402 is POST");
ok(oa.paths["/api/x402/x402-md-links"] && oa.paths["/api/x402/x402-md-links"].post, "openapi x402-md-links is POST");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
