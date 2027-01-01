import "./fixtures/legacy-settlement-proof.mjs";
// Focused vertical MCP slices. Run: node tests-x402/test-mcp-slices.mjs
import fullHandler, { handleRpc, toolList, PAID } from "../api/mcp-x402.mjs";
import osintHandler from "../api/mcp-osint.mjs";
import complianceHandler from "../api/mcp-compliance.mjs";
import legalHandler from "../api/mcp-legal.mjs";
import securityHandler from "../api/mcp-security.mjs";
import slicesHandler from "../api/mcp-slices.mjs";
import { SLICES, SLICE_IDS, sliceDiscovery, sliceToolList } from "../api/_lib/mcp-slices.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
delete process.env.CDP_API_KEY_ID; delete process.env.CDP_API_KEY_SECRET;

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: undefined, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }
const rpc = async (handler, body, deps) => { const res = mkRes(); await handler({ method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body }, res, deps); return res; };

const HANDLERS = { osint: osintHandler, compliance: complianceHandler, legal: legalHandler, security: securityHandler };
const BOUNDS = { osint: [15, 35], compliance: [15, 30], legal: [10, 25], security: [15, 30] };
const REQUIRED = {
  osint: ["lookalike_domain_scan", "eori_check", "sanctions_screen", "vat_check", "iban_check", "domain_trust", "x402_whois", "x402_ssl_expiry_verdict", "company_enrich", "uk_officers_psc"],
  compliance: ["wcag_page_audit", "cookie_consent_audit", "npm_license_audit", "eori_check", "vendor_legal_audit", "sanctions_screen", "vat_check"],
  legal: ["vendor_legal_audit", "cookie_consent_audit", "wcag_page_audit", "npm_license_audit"],
  security: ["x402_ssl_expiry_verdict", "x402_dns_lookup", "x402_email_dns_verdict", "lookalike_domain_scan", "x402_header_check", "npm_license_audit", "package_guard"],
};
const BANNED = /(?:^|_)(?:cost|calculator|estimator|forecast|roi|percent|converter|convert|formatter|extract_|text_|yaml_json|xml_json|toml_json|csv2json|json2csv|units|translate|slugify|base64|jokes)(?:_|$)|list_tools_pricing|x402_percent|x402_text_case|x402_md_table/i;
const GENERIC_DESC = /^(a tool|todo|placeholder|description|n\/a)\b/i;
const PAID_NAMES = new Set(PAID.map((p) => p.name));
const FULL = toolList(false);

ok(FULL.length >= 661, "full /mcp catalog still has 661 tools, got " + FULL.length);
ok(FULL[0].name === "list_tools_pricing", "full catalog still starts with list_tools_pricing");

const names = new Set();
for (const id of SLICE_IDS) {
  const slice = SLICES[id];
  ok(slice.serverInfo.name === `sipiteno-${id}-mcp`, `${id} serverInfo.name is sipiteno-${id}-mcp`);
  ok(slice.serverInfo.title && slice.serverInfo.description, `${id} serverInfo has title and description`);
  ok(!names.has(slice.serverInfo.name), `${id} serverInfo.name is distinct`);
  names.add(slice.serverInfo.name);
  const [lo, hi] = BOUNDS[id];
  ok(slice.tools.length >= lo && slice.tools.length <= hi, `${id} tool count ${slice.tools.length} is within ${lo}-${hi}`);
  ok(new Set(slice.tools).size === slice.tools.length, `${id} tool names are unique`);
  for (const req of REQUIRED[id]) ok(slice.tools.includes(req), `${id} includes required tool ${req}`);
  for (const name of slice.tools) {
    const tool = FULL.find((t) => t.name === name);
    ok(PAID_NAMES.has(name), `${id} ${name} exists in the live paid registry`);
    ok(tool && tool.inputSchema && tool.inputSchema.type === "object", `${id} ${name} has object JSON Schema`);
    ok(tool && typeof tool.description === "string" && tool.description.length >= 80 && !GENERIC_DESC.test(tool.description), `${id} ${name} has a clear non-generic description`);
    ok(!BANNED.test(name) && !/\b(calculator|cost estimator|pricing estimator|text converter)\b/i.test(tool.description), `${id} ${name} is not a calculator, converter, or generic utility`);
  }
}

const discovery = sliceDiscovery();
ok(discovery.catalog === "https://sipiteno.com/mcp" && discovery.slices.length === 5, "discovery lists 5 slices and the full catalog URL");
ok(discovery.slices.every((s) => s.tool_count === s.tools.length && s.url.startsWith("https://sipiteno.com/mcp/")), "discovery entries have URLs, counts, and tool names");

let dres = mkRes();
slicesHandler({ method: "GET", headers: {} }, dres);
ok(dres.code === 200 && dres.body.slices.length === 5 && dres.body.slices[0].tools.length === SLICES.osint.tools.length, "GET /api/mcp/slices returns slice discovery");
dres = mkRes();
slicesHandler({ method: "POST", headers: {} }, dres);
ok(dres.code === 405, "POST /api/mcp/slices -> 405");

for (const id of SLICE_IDS) {
  const handler = HANDLERS[id];
  let r = await rpc(handler, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  ok(r.code === 200 && r.body.result.protocolVersion === "2025-06-18", `${id} initialize negotiates 2025-06-18`);
  ok(r.body.result.serverInfo.name === `sipiteno-${id}-mcp` && r.body.result.serverInfo.title === SLICES[id].serverInfo.title, `${id} initialize returns distinct serverInfo`);
  ok(r.body.result.serverInfo.name !== "com.sipiteno/agent-prechecks", `${id} initialize is not the full-catalog serverInfo`);

  r = await rpc(handler, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  const listed = r.body.result.tools.map((t) => t.name);
  ok(listed.length === SLICES[id].tools.length, `${id} tools/list count matches curated subset`);
  ok(listed.join(",") === SLICES[id].tools.join(","), `${id} tools/list returns exactly the curated names`);
  ok(!listed.includes("list_tools_pricing") && !listed.includes("x402_percent") && !listed.includes("x402_text_case"), `${id} tools/list excludes pricing catalog, calculators, and converters`);
  ok(listed.every((n) => sliceToolList(id).some((t) => t.name === n)), `${id} listed tools resolve from the live manifest`);

  const inSlice = SLICES[id].tools[0];
  r = await rpc(handler, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: inSlice, arguments: {} } });
  const out = r.body.result;
  const sc = out && out.structuredContent;
  ok(out && out.isError === true && sc && sc.x402Version === 2 && sc.accepts && sc.accepts[0] && sc.accepts[0].payTo === PAYTO, `${id} in-slice unpaid ${inSlice} returns x402 PaymentRequired`);

  r = await rpc(handler, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "x402_percent", arguments: { value: 1, percent: 2 } } });
  ok(r.body.error && r.body.error.code === -32602 && /not on the/.test(r.body.error.message), `${id} out-of-slice calculator is rejected fail-closed`);
  r = await rpc(handler, { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "list_tools_pricing", arguments: {} } });
  ok(r.body.error && r.body.error.code === -32602, `${id} full-catalog list_tools_pricing is rejected fail-closed`);
  r = await rpc(handler, { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "nope", arguments: {} } });
  ok(r.body.error && r.body.error.code === -32602, `${id} unknown tool is rejected fail-closed`);

  let res = mkRes(); await handler({ method: "GET", headers: {} }, res);
  ok(res.code === 405, `${id} GET -> 405 matching /mcp`);
  res = mkRes(); await handler({ method: "OPTIONS", headers: {} }, res);
  ok(res.code === 204 && res.h["access-control-allow-origin"] === "*", `${id} OPTIONS CORS`);
}

// every curated tool is wired: unpaid call reaches the x402 gate
for (const id of SLICE_IDS) {
  for (const name of SLICES[id].tools) {
    const r = await rpc(HANDLERS[id], { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name, arguments: {} } });
    const out = r.body.result;
    const sc = out && out.structuredContent;
    ok(out && out.isError === true && sc && sc.x402Version === 2 && sc.accepts && sc.accepts[0] && r.body.error == null, `${id} ${name} in-slice unpaid call returns x402 PaymentRequired`);
  }
}

// paid in-slice call still settles through the shared x402 path
const fakeFetch = async (url) => {
  const ep = String(url).split("/").pop();
  const payload = ep === "verify" ? { isValid: true, payer: "0xabc" } : { success: true, transaction: "0xtx", network: "eip155:8453", payer: "0xabc" };
  return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify(payload) };
};
const payment = { x402Version: 2, accepted: { scheme: "exact", network: "eip155:8453", amount: "3000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }, payload: { signature: "0x00", authorization: {} } };
let paid = await rpc(osintHandler, { jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819", bic: "NWBKGB2L" }, _meta: { "x402/payment": payment } } }, { fetch: fakeFetch });
ok(!paid.body.result.isError && paid.body.result.structuredContent.valid === true, "osint paid iban_check returns the answer");

paid = await rpc(osintHandler, { jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "fx_rate", arguments: { from: "USD", to: "EUR" }, _meta: { "x402/payment": payment } } }, { fetch: fakeFetch });
ok(paid.body.error && paid.body.error.code === -32602, "osint paid out-of-slice fx_rate is still rejected");

// /mcp remains backward compatible
let full = await rpc(fullHandler, { jsonrpc: "2.0", id: 20, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
ok(full.body.result.serverInfo.name === "com.sipiteno/agent-prechecks", "/mcp initialize serverInfo unchanged");
full = await rpc(fullHandler, { jsonrpc: "2.0", id: 21, method: "tools/list" });
ok(full.body.result.tools.length === FULL.length && full.body.result.tools.length >= 661, "/mcp tools/list still returns the full catalog");
ok(full.body.result.tools.some((t) => t.name === "x402_percent") && full.body.result.tools.some((t) => t.name === "iban_check"), "/mcp still exposes calculators and OSINT tools together");
full = await rpc(fullHandler, { jsonrpc: "2.0", id: 22, method: "tools/call", params: { name: "x402_percent", arguments: {} } });
ok(full.body.result && full.body.result.isError === true && full.body.error == null, "/mcp still executes out-of-slice tools such as x402_percent");
full = await rpc(fullHandler, { jsonrpc: "2.0", id: 23, method: "tools/call", params: { name: "iban_check", arguments: {} } });
ok(full.body.result && full.body.result.isError === true, "/mcp still executes iban_check");
const ping = await handleRpc({ jsonrpc: "2.0", id: 24, method: "ping" });
ok(ping.result && Object.keys(ping.result).length === 0, "/mcp ping unchanged");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
