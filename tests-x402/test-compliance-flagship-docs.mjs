import "./fixtures/legacy-settlement-proof.mjs";
// Compliance flagship docs + fail-closed validation.
// Run: node tests-x402/test-compliance-flagship-docs.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, { TOOLS } from "../api/x402/[tool].mjs";
import { toolList } from "../api/mcp-x402.mjs";
import { vatCheckTool } from "../api/_lib/x402tools/vat-check.mjs";
import { sanctionsScreenTool } from "../api/_lib/x402tools/sanctions-screen.mjs";
import { validateQuery, vendorLegalAuditTool } from "../api/_lib/x402tools/vendor-legal-audit.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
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
const sig = Buffer.from(JSON.stringify({ x402Version: 2, accepted: {}, payload: { signature: "0x00", authorization: {} } })).toString("base64");
const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];

async function call(tool, query, { headers = {}, fetchImpl, lookup = publicLookup } = {}) {
  const calls = [];
  const f = async (u, o = {}) => {
    const url = String(u);
    if (url.includes("facilitator") || url.includes("/platform/v2/x402/verify") || url.includes("/platform/v2/x402/settle")) {
      calls.push(url.split("/").pop());
      const ep = url.split("/").pop();
      return new Response(JSON.stringify(ep === "verify" ? { isValid: true, payer: "0xabc" } : { success: true, transaction: "0xtx", network: "eip155:8453" }));
    }
    calls.push("upstream");
    if (fetchImpl) return fetchImpl(url, o);
    throw new Error("unexpected upstream " + url);
  };
  const res = mkRes();
  await handler({ method: "GET", headers, query: { tool, ...query } }, res, { fetch: f, env: { SIPI_X402_PAY_TO_WALLET: PAYTO }, lookup });
  return { res, calls };
}

const llms = readFileSync("llms.txt", "utf8");
const llmsPub = readFileSync("public/llms.txt", "utf8");
const llmsFull = readFileSync("llms-full.txt", "utf8");
ok(llms === llmsPub, "root llms.txt matches public/llms.txt");
ok(Buffer.byteLength(llms) <= 10240, "llms.txt stays within the 10 KB short-briefing budget (" + Buffer.byteLength(llms) + ")");
for (const needle of [
  "vat-check-preview?vat=IE6388047V",
  "vat-check?vat=IE6388047V",
  "\"name\":\"vat_check\"",
  "sanctions-screen-preview?name=Viktor%20Bout",
  "sanctions-screen?name=Viktor%20Bout",
  "\"name\":\"sanctions_screen\"",
  "vendor-legal-audit-preview?domain=stripe.com",
  "vendor-legal-audit?domain=stripe.com",
  "\"name\":\"vendor_legal_audit\"",
]) {
  ok(llms.includes(needle), "llms.txt includes " + needle);
  ok(llmsFull.includes(needle), "llms-full.txt includes " + needle);
}

const oa = JSON.parse(readFileSync("public/openapi.json", "utf8"));
for (const [path, mcpName, argKey, argVal] of [
  ["/api/x402/vat-check", "vat_check", "vat", "IE6388047V"],
  ["/api/x402/sanctions-screen", "sanctions_screen", "name", "Viktor Bout"],
  ["/api/x402/vendor-legal-audit", "vendor_legal_audit", "domain", "stripe.com"],
]) {
  const op = oa.paths[path] && oa.paths[path].get;
  ok(Boolean(op), path + " present in OpenAPI");
  const examples = op && op["x-sipiteno-call-examples"];
  ok(examples && examples.curl_preview.includes("-preview") && examples.curl_paid_402.includes(path), path + " OpenAPI has preview and paid curl examples");
  ok(examples && examples.mcp_tools_call.params.name === mcpName && examples.mcp_tools_call.params.arguments[argKey] === argVal, path + " OpenAPI has MCP tools/call arguments");
  const params = (op && op.parameters) || [];
  ok(params.every((p) => p.description && p.example !== "" && p.example !== undefined), path + " OpenAPI params have descriptions and non-empty examples");
}

const tools = Object.fromEntries(toolList(false).map((t) => [t.name, t]));
ok(tools.vat_check.inputSchema.properties.vat.examples[0] === "IE6388047V", "MCP vat_check schema carries vat example");
ok(tools.sanctions_screen.inputSchema.properties.name.examples[0] === "Viktor Bout", "MCP sanctions_screen schema carries name example");
ok(tools.vendor_legal_audit.inputSchema.properties.domain.examples[0] === "stripe.com", "MCP vendor_legal_audit schema carries domain example");
ok(Array.isArray(tools.sanctions_screen.inputSchema.properties.type.enum), "MCP sanctions_screen type enum is published");

ok(vatCheckTool.validate({}).error === "missing_vat", "vat-check missing vat -> missing_vat");
ok(vatCheckTool.validate({ vat: "   " }).error === "missing_vat", "vat-check blank vat -> missing_vat");
ok(vatCheckTool.validate({ vat: "ZZ1" }).error === "invalid_vat_format", "vat-check bad prefix -> invalid_vat_format");
ok(sanctionsScreenTool.validate({}).error === "missing_name", "sanctions missing name -> missing_name");
ok(sanctionsScreenTool.validate({ name: "   " }).error === "missing_name", "sanctions blank name -> missing_name");
ok(sanctionsScreenTool.validate({ name: "!!" }).error === "invalid_name", "sanctions punctuation name -> invalid_name");
ok(validateQuery({}).error === "missing_domain_or_url", "vendor-legal missing domain/url");
ok(validateQuery({ domain: "localhost" }).error === "invalid_domain", "vendor-legal localhost rejected");
ok(validateQuery({ url: "http://127.0.0.1/terms" }).ok === false, "vendor-legal SSRF URL rejected");

const validated = validateQuery({ domain: "example.com", include_quotes: "false" });
ok(validated.ok && validated.value.mode === "domain" && validated.value.includeQuotes === false, "validateQuery domain mode");
const again = validateQuery(validated.value);
ok(again.ok && again.value.mode === "domain" && again.value.includeQuotes === false, "validateQuery accepts already-validated paid-path value");
const forged = validateQuery({
  mode: "url",
  origin: "http://127.0.0.1",
  domain: "example.com",
  url: "http://127.0.0.1/terms",
  includeQuotes: true,
});
ok(forged.ok === false, "forged validated-shape private URL is rejected");

for (const [slug, q] of [
  ["vat-check", {}],
  ["sanctions-screen", {}],
  ["vendor-legal-audit", {}],
]) {
  const unpaid = await call(slug, q, { fetchImpl: () => { throw new Error("no fetch"); } });
  ok(unpaid.res.code === 402 && unpaid.calls.length === 0, `${slug} unpaid bare probe still returns 402 challenge`);
  const paid = await call(slug, q, { headers: { "payment-signature": sig }, fetchImpl: () => { throw new Error("no fetch"); } });
  ok(paid.res.code === 400 && !paid.calls.includes("verify") && !paid.calls.includes("settle"), `${slug} paid empty -> 400 before verify/settle`);
}
for (const [slug, q] of [
  ["vat-check", { vat: "" }],
  ["vat-check", { vat: "INVALID" }],
  ["sanctions-screen", { name: "" }],
  ["vendor-legal-audit", { domain: "localhost" }],
]) {
  const unpaid = await call(slug, q, { fetchImpl: () => { throw new Error("no fetch"); } });
  ok(unpaid.res.code === 400 && unpaid.res.body.ok === false && unpaid.res.body.charged === false && unpaid.calls.length === 0, `${slug} unpaid explicit invalid input -> 400 before 402`);
  const paid = await call(slug, q, { headers: { "payment-signature": sig }, fetchImpl: () => { throw new Error("no fetch"); } });
  ok(paid.res.code === 400 && !paid.calls.includes("verify") && !paid.calls.includes("settle"), `${slug} paid invalid -> 400 before verify/settle`);
}

const previewVat = mkRes();
await handler({ method: "GET", headers: {}, query: { tool: "vat-check-preview", vat: "" } }, previewVat, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
ok(previewVat.code === 400 && previewVat.body.charged !== true, "vat-check preview empty vat -> 400, not charged");
const previewSanc = mkRes();
await handler({ method: "GET", headers: {}, query: { tool: "sanctions-screen-preview", name: "" } }, previewSanc, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
ok(previewSanc.code === 400, "sanctions preview empty name -> 400");
const previewVla = mkRes();
await handler({ method: "GET", headers: {}, query: { tool: "vendor-legal-audit-preview" } }, previewVla, { env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
ok(previewVla.code === 400 && previewVla.body.charged === false, "vendor-legal preview missing domain -> 400, charged false");

const HOME = `<html><body><h1>Example vendor homepage with enough text for a fetch</h1><p>Enterprise workflow automation and developer APIs for modern engineering teams around the world with uptime guarantees and support.</p><footer><a href="/terms">Terms of Service</a><a href="/privacy">Privacy Policy</a></footer></body></html>`;
const TERMS = `<html><body><h1>Terms of Service</h1><p>By using our service, you agree that we may train and improve our AI models using customer data and user content you submit. All disputes are subject to binding arbitration.</p></body></html>`;
const PRIV = `<html><body><h1>Privacy Policy</h1><p>You have the right to delete your personal information and request erasure at any time under GDPR. We maintain a public list of subprocessors.</p></body></html>`;
const pageFetch = async (url) => {
  const u = String(url).replace(/\/$/, "");
  const map = {
    "https://example.com/robots.txt": ["User-agent: *\nAllow: /", "text/plain"],
    "https://example.com": [HOME, "text/html"],
    "https://example.com/terms": [TERMS, "text/html"],
    "https://example.com/privacy": [PRIV, "text/html"],
  };
  const hit = map[u];
  if (!hit) return new Response("Not Found", { status: 404, headers: { "content-type": "text/html" } });
  return new Response(hit[0], { status: 200, headers: { "content-type": hit[1] } });
};

const rawRun = await vendorLegalAuditTool.run({ domain: "example.com" }, { fetch: pageFetch, lookup: publicLookup });
ok(rawRun.ok && rawRun.result.mode === "domain" && rawRun.result.discovered_policies.length >= 2, "raw domain run discovers terms and privacy");
const paidShape = await vendorLegalAuditTool.run(validateQuery({ domain: "example.com" }).value, { fetch: pageFetch, lookup: publicLookup });
ok(paidShape.ok && paidShape.result.mode === "domain" && paidShape.result.discovered_policies.some((p) => p.kind === "terms") && paidShape.result.discovered_policies.some((p) => p.kind === "privacy"), "paid-path validated domain value still discovers terms and privacy");

const paidHttp = await call("vendor-legal-audit", { domain: "example.com" }, { headers: { "payment-signature": sig }, fetchImpl: pageFetch });
ok(paidHttp.res.code === 200 && paidHttp.res.body.mode === "domain" && paidHttp.calls.includes("settle"), "paid HTTP vendor-legal-audit domain= keeps domain mode and settles");
ok(paidHttp.res.body.discovered_policies.some((p) => String(p.final_url).endsWith("/terms")), "paid HTTP vendor-legal-audit fetched /terms");

ok(TOOLS["vat-check"] && TOOLS["sanctions-screen"] && TOOLS["vendor-legal-audit"], "three compliance tools remain registered");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
