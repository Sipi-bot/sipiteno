// API quality hardening: OpenAPI, ReDoS, SSRF, POST parse, MCP, catalog preview, JSON 404.
// Run: node tests-x402/test-api-quality.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, { TOOLS } from "../api/x402/[tool].mjs";
import { PAID } from "../api/mcp-x402.mjs";
import catalogPreview from "../api/x402-preview.mjs";
import json404 from "../api/[...path].mjs";
import mcpHandler from "../api/mcp-x402.mjs";
import { isPrivateIp } from "../api/_lib/ssrf-guard.mjs";
import { parsePublicUrl } from "../api/_lib/x402tools/net.mjs";
import { regexTool } from "../api/_lib/x402tools/x402-regex.mjs";
import { testBuyReadinessTool } from "../api/_lib/x402tools/x402-test-buy-readiness.mjs";
import { directoryCoverageTool } from "../api/_lib/x402tools/x402-directory-coverage.mjs";
import { paytoStabilityTool } from "../api/_lib/x402tools/x402-payto-stability.mjs";
import { validateHttpsUrl } from "../api/_lib/x402tools/html-audit-fetch.mjs";
import { wcagPageAuditTool } from "../api/_lib/x402tools/wcag-page-audit.mjs";
import { cookieConsentAuditTool } from "../api/_lib/x402tools/cookie-consent-audit.mjs";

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

async function callTool(slug, { method = "GET", query = {}, body, headers = {} } = {}) {
  const res = mkRes();
  await handler({ method, headers, query: { tool: slug, ...query }, body }, res, { env: { SIPI_X402_PAY_TO_WALLET: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" } });
  return res;
}

// --- OpenAPI ---
const oa = JSON.parse(readFileSync("public/openapi.json", "utf8"));
const ids = new Set();
let ops = 0, missingOp = 0, dups = 0, dupSummaries = 0;
const summaries = new Set(); let bare200 = 0, missing200 = 0, missingDesc = 0, missingPay = 0, preview402 = 0, missingErr = 0;
for (const [p, methods] of Object.entries(oa.paths || {})) {
  for (const [m, op] of Object.entries(methods)) {
    if (!op || typeof op !== "object" || m.startsWith("x-")) continue;
    ops++;
    if (op.summary && summaries.has(op.summary)) dupSummaries++;
    else if (op.summary) summaries.add(op.summary);
    if (!op.operationId) missingOp++;
    else if (ids.has(op.operationId)) dups++;
    else ids.add(op.operationId);
    const sch = op.responses?.["200"]?.content?.["application/json"]?.schema;
    if (!op.responses?.["200"]?.content) missing200++;
    else if (!sch || (sch.type === "object" && !sch.properties && !sch.$ref && sch.additionalProperties === undefined)) bare200++;
    for (const par of op.parameters || []) if (!par.description) missingDesc++;
    const paidPath = PAID.some((x) => (x.tool.path || `/api/x402/${x.slug}`) === p);
    const preview = !paidPath && (p.endsWith("-preview") || p === "/api/x402/source-search-preview");
    if (preview && op.responses?.["402"]) preview402++;
    if (paidPath && !op["x-payment-info"]) missingPay++;
    for (const [code, resp] of Object.entries(op.responses || {})) {
      if (!/^4/.test(code) && code !== "424") continue;
      if (resp?.content?.["application/json"]?.schema?.$ref !== "#/components/schemas/ErrorResponse") missingErr++;
    }
  }
}
ok(ops >= 600 && missingOp === 0 && dups === 0 && ids.size === ops, `OpenAPI unique operationIds (${ids.size}/${ops})`);
ok(dupSummaries === 0, `OpenAPI unique summaries (dups=${dupSummaries})`);
ok(oa.paths["/api/x402/preflight"] && Object.values(oa.paths["/api/x402/preflight"])[0].operationId === "get_x402_preflight", "operationId get_x402_preflight");
ok(missing200 === 0 && bare200 === 0, "every operation has a structured 200 JSON schema");
ok(oa.components?.securitySchemes?.x402Payment && oa.components?.securitySchemes?.mppPayment, "securitySchemes document x402 and MPP");
ok(oa.components?.schemas?.ErrorResponse?.required?.includes("error"), "shared ErrorResponse schema");
ok(missingErr === 0, "4xx/424 responses use ErrorResponse JSON");
ok(missingDesc === 0, "every parameter has a description");
ok(preview402 === 0, "free preview operations have no 402");
ok(missingPay === 0, "paid x402 operations carry x-payment-info");
ok(PAID.every((x) => oa.paths[x.tool.path || `/api/x402/${x.slug}`]), `OpenAPI contains every PAID path (${PAID.length})`);
ok(oa.paths["/api/x402/agent-payee-checks"]?.post?.["x-payment-info"]?.offers?.[0]?.amount === "20000", "agent-payee-checks OpenAPI price is live $0.02, not stale bundle $0.15");
for (const slug of ["x402-storefront-buyable-audit", "x402-staq-wallet-fit", "x402-sui-vault-fit", "x402-agent-checkout-survival"]) {
  const op = Object.values(oa.paths[`/api/x402/${slug}`] || {})[0];
  ok(Boolean(op && op["x-payment-info"]), `${slug} has x-payment-info`);
}
const paid = Object.values(oa.paths["/api/x402/preflight"] || {})[0];
ok(paid?.responses?.["402"]?.description === "Payment Required" && paid.responses["402"].content["application/json"], "402 description and JSON content");
ok(Array.isArray(paid.security) && paid.security.length === 2, "paid operations declare security");

// --- ReDoS ---
const redos = regexTool.validate({ pattern: "(a+)+$", text: "aaaaaaaaaaaaaaaaaaaa!" });
ok(redos.ok === false && redos.status === 422 && redos.error === "pattern_too_complex", "regex validate rejects (a+)+$");
const t0 = Date.now();
const previewRedos = await callTool("x402-regex-preview", { query: { pattern: "(a+)+$", text: "aaaaaaaaaaaaaaaaaaaa!" } });
ok(previewRedos.code === 422 && previewRedos.body.error === "pattern_too_complex" && Date.now() - t0 < 1000, "regex preview (a+)+$ -> 422 under 1s");

// --- SSRF ---
ok(isPrivateIp("::ffff:7f00:1") && isPrivateIp("::ffff:127.0.0.1") && isPrivateIp("64:ff9b::7f00:1"), "mapped IPv6 hex, dotted, and NAT64 are private");
ok(parsePublicUrl("http://[::ffff:7f00:1]/").ok === false, "parsePublicUrl rejects [::ffff:7f00:1]");
ok(validateHttpsUrl({ url: "http://[::ffff:127.0.0.1]/" }).ok === false, "clone URL guard rejects mapped loopback");
ok(wcagPageAuditTool.validate({ url: "http://10.0.0.1/" }).ok === false, "wcag-page-audit rejects RFC1918");
ok(cookieConsentAuditTool.validate({ url: "http://169.254.169.254/" }).ok === false, "cookie-consent-audit rejects metadata IP");
ok(testBuyReadinessTool.validate({ url: "http://10.0.0.1/pay" }).ok === false, "test-buy-readiness rejects private IP");
ok(directoryCoverageTool.validate({ url: "http://10.0.0.1" }).ok === false, "directory-coverage rejects private IP");
ok(paytoStabilityTool.validate({ url: "http://169.254.169.254" }).ok === false, "payto-stability rejects metadata IP");
ok(testBuyReadinessTool.validate({ url: "http://169.254.169.254/" }).error === "host_not_allowed", "test-buy-readiness metadata IP -> host_not_allowed");

// --- POST body parsing ---
for (const slug of ["injection-screen", "sign-or-stop", "tx-guard", "csv-preflight"]) {
  const bad = await callTool(slug, { method: "POST", body: "{not json", headers: { "content-type": "application/json" } });
  ok(bad.code === 400 && bad.body.error === "invalid_json", `${slug} malformed JSON -> 400 invalid_json`);
  const arr = await callTool(slug, { method: "POST", body: [1, 2], headers: { "content-type": "application/json" } });
  ok(arr.code === 400 && arr.body.error === "invalid_body", `${slug} array body -> 400 invalid_body`);
  const big = await callTool(slug, { method: "POST", body: { pad: "x".repeat(1_000_001) }, headers: { "content-type": "application/json" } });
  ok(big.code === 413 && big.body.error === "payload_too_large", `${slug} oversized body -> 413`);
}
const previewBad = await callTool("injection-screen-preview", { method: "POST", body: "{nope", headers: { "content-type": "application/json" } });
ok(previewBad.code === 400 && previewBad.body.error === "invalid_json", "preview malformed JSON -> 400, no demo fallback");
const csvEmpty = await callTool("csv-preflight-preview", { method: "POST", body: { csv: "" }, headers: { "content-type": "application/json" } });
ok(csvEmpty.code === 400 && csvEmpty.body.error === "missing_csv", "csv-preflight empty csv -> 400");
const csvPreviewBad = await callTool("csv-preflight-preview", { method: "POST", body: "{bad", headers: { "content-type": "application/json" } });
ok(csvPreviewBad.code === 400 && csvPreviewBad.body.error === "invalid_json", "csv-preflight preview malformed JSON -> 400");

// --- MCP ---
async function mcp(body, headers = { "content-type": "application/json" }) {
  const res = mkRes();
  await mcpHandler({ method: "POST", headers, body }, res);
  return res;
}
const parseErr = await mcp("{not json");
ok(parseErr.code === 400 && String(parseErr.h["content-type"] || "").includes("application/json") && parseErr.body.jsonrpc === "2.0" && parseErr.body.id === null && parseErr.body.error.code === -32700 && parseErr.body.error.message === "Parse error", "MCP malformed JSON -> -32700");
const wrongType = await mcp({ jsonrpc: "2.0", id: 1, method: "ping" }, { "content-type": "text/plain" });
ok(wrongType.code === 415 && wrongType.body.error, "MCP text/plain -> 415 JSON");
const badProto = await mcp({ jsonrpc: "2.0", id: 1, method: "ping" }, { "content-type": "application/json", "mcp-protocol-version": "1999-01-01" });
ok(badProto.code === 400 && badProto.body.error, "MCP unsupported protocol version -> 400");
const skillByName = await mcp({ jsonrpc: "2.0", id: 2, method: "skills/get", params: { name: "sipiteno-prechecks" } });
ok(skillByName.body.result?.skill?.uri === "skill://sipiteno-prechecks/SKILL.md", "skills/get accepts name");
const skillMissing = await mcp({ jsonrpc: "2.0", id: 3, method: "skills/get", params: { name: "missing-skill" } });
ok(skillMissing.body.error && /missing-skill/.test(skillMissing.body.error.message), "skills/get unknown name is reported");
const listed = await mcp({ jsonrpc: "2.0", id: 4, method: "tools/list" });
const hero = (listed.body.result.tools || []).find((t) => t.name === "sign_or_stop");
ok(hero && hero.outputSchema && hero.outputSchema.type === "object", "hero MCP tool sign_or_stop has outputSchema");

// --- catalog preview + JSON 404 ---
const cat = mkRes();
await catalogPreview({ method: "GET", headers: {}, query: {} }, cat);
ok(cat.code === 200 && cat.body.preview === true && cat.body.charged === false && cat.body.count === PAID.length, "GET /api/x402-preview lists catalog");
ok(Object.keys(TOOLS).length + 1 === PAID.length, "TOOLS plus store-check equals PAID registry");
const nf = mkRes();
json404({ method: "GET", query: { path: ["does-not-exist"] } }, nf);
ok(nf.code === 404 && nf.body.error === "not_found" && String(nf.h["content-type"] || "").includes("application/json"), "unknown /api path returns JSON 404");

// --- example validity regressions (2026-12-28 perfect audit) ---
const paramExample = (path, name) => {
  const op = Object.values(oa.paths[path] || {})[0] || {};
  const par = (op.parameters || []).find((p) => p.name === name) || {};
  return par.example;
};
ok(/^0x[0-9a-fA-F]{40}$/.test(String(paramExample("/api/x402/wallet-multicall", "tokens"))), "wallet-multicall tokens example is a contract address, not a symbol");
ok(!Number.isNaN(Date.parse(String(paramExample("/api/x402/x402-deadline-check", "now")))), "deadline-check now example is ISO 8601, not 'server'");
ok(String(paramExample("/api/x402/gas-cost-estimate", "value")) === "0", "gas-cost-estimate value example is 0 for the token-transfer example");
ok(paramExample("/api/x402/x402-startup-signal-lookup", "sector") === "enterprise-saas", "startup-signal sector example matches the example org sector");
ok(typeof paramExample("/api/x402/x402-gas-verdict", "usd_amount") === "number", "numeric parameter examples are numbers, not strings");
ok(readFileSync("scripts/gen-llms-short.mjs", "utf8").includes("sipiteno.com/three-doors"), "llms generator keeps the Three doors line across builds");
const nfIndex = mkRes();
json404({ method: "GET", query: { path: ["nope", "index.html"] } }, nfIndex);
ok(nfIndex.body.path === "/api/nope", "JSON 404 path does not leak /index.html");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
