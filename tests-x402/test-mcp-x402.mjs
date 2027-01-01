import "./fixtures/legacy-settlement-proof.mjs";
// Tests for api/mcp-x402.mjs (MCP streamable HTTP + x402 MCP transport). Run: node tests-x402/test-mcp-x402.mjs
import handler, { handleRpc, toolList, PAID } from "../api/mcp-x402.mjs";
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
delete process.env.CDP_API_KEY_ID; delete process.env.CDP_API_KEY_SECRET;
let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: undefined, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }
const rpc = async (body, deps) => { const res = mkRes(); await handler({ method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body }, res, deps); return res; };
const PRICES = { sign_or_stop: 10000, preflight: 5000, trust_check: 5000, package_guard: 5000, token_safety: 20000, domain_trust: 10000, email_check: 5000, vat_check: 10000, fx_rate: 2000, page_read: 10000, store_policy: 20000, injection_screen: 5000, store_check: 50000, sanctions_screen: 5000, tx_guard: 10000, iban_check: 5000, source_search: 5000 };

// initialize
let r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
ok(r.code === 200 && r.body.result.protocolVersion === "2025-06-18", "initialize negotiates 2025-06-18");
ok(r.body.result.capabilities.tools && r.body.result.capabilities.resources && r.body.result.capabilities.extensions && r.body.result.capabilities.extensions["io.modelcontextprotocol/skills"] && r.body.result.serverInfo.name === "com.sipiteno/agent-prechecks", "initialize advertises tools + skills extension + serverInfo");
r = await rpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } });
ok(r.body.result.protocolVersion === "2025-11-25", "unknown protocol version -> latest supported");
r = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
ok(r.code === 202, "notification -> 202 no body");
r = await rpc({ jsonrpc: "2.0", id: 3, method: "ping" });
ok(r.body.result && Object.keys(r.body.result).length === 0, "ping");

// tools/list
r = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/list" });
const tools = r.body.result.tools;
ok(tools.length >= 300, "tools/list returns the full catalog (300+), got " + tools.length);
ok(tools[0].name === "list_tools_pricing", "free pricing tool first");
ok(tools.every((t) => /^[a-z0-9_]+$/.test(t.name) && t.description && t.inputSchema && t.inputSchema.type === "object"), "every tool has snake_case name, description, object inputSchema");
ok(Object.keys(PRICES).every((n) => tools.some((t) => t.name === n)), "all 17 paid routes exposed");
ok(!tools.some((t) => /\bchatbot\b|\bvoice\b|conversational/i.test(t.name + " " + t.description)), "no chatbot/voice/conversational tools");

// unpaid calls -> x402 PaymentRequired per MCP transport spec
for (const p of PAID) {
  const res = await rpc({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: p.name, arguments: {} } });
  const out = res.body.result;
  const sc = out && out.structuredContent;
  const a = sc && sc.accepts && sc.accepts[0];
  const pinned = PRICES[p.name] !== undefined;
  ok(out.isError === true && sc.x402Version === 2 && a && a.payTo === PAYTO && (pinned ? a.amount === String(PRICES[p.name]) : /^[0-9]+$/.test(a.amount)) && a.network === "eip155:8453" && a.asset === "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" && a.scheme === "exact", `${p.name}: unpaid -> isError PaymentRequired, payTo ok, amount ${a ? a.amount : "?"}${pinned ? " (pinned)" : ""}`);
  ok(out.content[0].type === "text" && out.content[0].text === JSON.stringify(sc), `${p.name}: content[0].text == JSON(structuredContent)`);
}

// pricing tool
r = await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "list_tools_pricing", arguments: {} } });
const pr = r.body.result.structuredContent;
ok(!r.body.result.isError && pr.payTo === PAYTO && pr.tools.length >= 300 && pr.tools.find((t) => t.tool === "source_search").price_usd === "$0.005" && pr.tools.find((t) => t.tool === "tx_guard").price_usd === "$0.01", "list_tools_pricing free, full catalog incl. source_search $0.005, payTo");

// paid flow with mocked facilitator (iban_check is offline)
const calls = [];
const fakeFetch = async (url, init) => {
  calls.push(String(url));
  const ep = String(url).split("/").pop();
  const payload = ep === "verify" ? { isValid: true, payer: "0xabc" } : { success: true, transaction: "0xtx", network: "eip155:8453", payer: "0xabc" };
  return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify(payload) };
};
const payment = { x402Version: 2, accepted: { scheme: "exact", network: "eip155:8453", amount: "3000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO, maxTimeoutSeconds: 60, extra: { name: "USD Coin", version: "2" } }, payload: { signature: "0x00", authorization: {} } };
r = await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819", bic: "NWBKGB2L" }, _meta: { "x402/payment": payment } } }, { fetch: fakeFetch });
let o = r.body.result;
ok(!o.isError && o.structuredContent.valid === true && o.structuredContent.x402.paid === true, "paid iban_check returns the answer");
ok(o._meta && o._meta["x402/payment-response"].success === true && o._meta["x402/payment-response"].transaction === "0xtx", "settlement in _meta[x402/payment-response]");
ok(calls.some((u) => u.endsWith("/verify")) && calls.some((u) => u.endsWith("/settle")), "verify then settle called");
const sentBody = null;

// payment as base64 string also accepted
calls.length = 0;
r = await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819" }, _meta: { "x402/payment": Buffer.from(JSON.stringify(payment)).toString("base64") } } }, { fetch: fakeFetch });
ok(!r.body.result.isError && calls.length === 2, "base64 payment string accepted");

// invalid input with payment -> error, never verify/settle
calls.length = 0;
r = await rpc({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "iban_check", arguments: {}, _meta: { "x402/payment": payment } } }, { fetch: fakeFetch });
o = r.body.result;
ok(o.isError === true && o.structuredContent.http_status === 400 && o.structuredContent.charged === false && calls.length === 0, "invalid input -> isError 400, no facilitator call");

// verify fails -> PaymentRequired with reason, no settle
const badFetch = async (url) => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify(String(url).endsWith("verify") ? { isValid: false, invalidReason: "insufficient_funds" } : { success: true }) });
r = await rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "iban_check", arguments: { iban: "GB29NWBK60161331926819" }, _meta: { "x402/payment": payment } } }, { fetch: badFetch });
o = r.body.result;
ok(o.isError && o.structuredContent.error === "insufficient_funds" && o.structuredContent.accepts[0].payTo === PAYTO, "verify failure -> PaymentRequired with reason");

// POST tool (tx_guard) unpaid with arguments
r = await rpc({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "tx_guard", arguments: { to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", data: "0x" } } });
ok(r.body.result.isError && r.body.result.structuredContent.accepts[0].amount === "10000", "tx_guard POST unpaid -> 402 requirements");

// errors
r = await rpc({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "nope" } });
ok(r.body.error && r.body.error.code === -32602, "unknown tool -> -32602");
r = await rpc({ jsonrpc: "2.0", id: 13, method: "foo/bar" });
ok(r.body.error && r.body.error.code === -32601, "unknown method -> -32601");
r = await rpc("{not json");
ok(r.code === 400 && r.body.error.code === -32700, "parse error -> 400 -32700");
r = await rpc([{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 2, method: "tools/list" }]);
ok(Array.isArray(r.body) && r.body.length === 2, "batch: 2 responses, notification skipped");
let res = mkRes(); await handler({ method: "GET", headers: {} }, res);
ok(res.code === 200 && res.body && res.body.ok === true && res.body.method === "POST" && res.body.endpoint === "https://sipiteno.com/mcp", "GET -> 200 JSON info (POST JSON-RPC unchanged)");
res = mkRes(); await handler({ method: "DELETE", headers: {} }, res);
ok(res.code === 405, "DELETE -> 405 (no sessions to delete)");
res = mkRes(); await handler({ method: "OPTIONS", headers: {} }, res);
ok(res.code === 204 && res.h["access-control-allow-origin"] === "*", "OPTIONS CORS");

// payTo missing -> not_configured, never a wrong address
delete process.env.SIPI_X402_PAY_TO_WALLET;
r = await rpc({ jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "iban_check", arguments: { iban: "x" } } });
ok(r.body.result.isError && r.body.result.structuredContent.error === "not_configured", "no wallet env -> not_configured");
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
