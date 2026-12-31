// Discovery-only MCP at /mcp/directory. Run: node tests-x402/test-mcp-directory.mjs
// Unpaid only: get_quote probes are mocked here, except the optional LIVE=1 check which sends
// one unpaid GET to https://sipiteno.com/api/x402/domain-trust (never a payment header).
import handler, { TOOLS, SERVER_INFO, SUPPORTED_VERSIONS, handleRpc } from "../api/mcp-directory.mjs";
import challengeHandler from "../api/openai-apps-challenge.mjs";
import { toolList } from "../api/mcp-x402.mjs";
import { atomicToDecimal } from "../api/_lib/mcp-directory-catalog.mjs";
import fs from "node:fs";

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: undefined, text: undefined, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, send(b) { this.text = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }
async function call(body, deps = {}, method = "POST", headers = { "content-type": "application/json" }) {
  const res = mkRes();
  await handler({ method, headers, body }, res, { lookup: async () => [{ address: "76.76.21.21", family: 4 }], ...deps });
  return res;
}
const rpc = (method, params, id = 1) => ({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const tool = (name, args) => rpc("tools/call", { name, arguments: args });

// initialize
for (const v of SUPPORTED_VERSIONS) {
  const r = await call(rpc("initialize", { protocolVersion: v }));
  ok(r.code === 200 && r.body.result.protocolVersion === v, "initialize negotiates " + v);
}
{
  const r = await call(rpc("initialize", { protocolVersion: "1999-01-01" }));
  ok(SUPPORTED_VERSIONS.includes(r.body.result.protocolVersion), "initialize falls back to a supported version");
  const si = r.body.result.serverInfo;
  ok(si.name === "com.sipiteno/agent-directory" && si.title === "Sipiteno x402 tool directory" && si.version === "1.0.0" && si.websiteUrl === "https://sipiteno.com", "serverInfo matches the brief");
  ok(/discovery only/i.test(r.body.result.instructions) && /never pays/i.test(r.body.result.instructions), "instructions say discovery only and never pays");
  ok(SERVER_INFO.name === "com.sipiteno/agent-directory", "exported SERVER_INFO");
}

// headers
{
  const r = await call(rpc("ping"));
  ok(/^application\/json/.test(r.h["content-type"]), "content-type application/json");
  ok(/no-store/.test(r.h["cache-control"]), "cache-control no-store");
  ok(r.h["access-control-allow-origin"] === "*", "CORS access-control-allow-origin * as on /mcp");
  const g = await call(undefined, {}, "GET");
  ok(g.code === 405 && g.body && g.body.error && /POST JSON-RPC/.test(g.body.error.message), "GET returns 405 with JSON hint");
  ok(/POST, OPTIONS/.test(g.h["allow"] || ""), "GET 405 Allow: POST, OPTIONS (as /mcp-lite)");
  const o = await call(undefined, {}, "OPTIONS");
  ok(o.code === 204, "OPTIONS returns 204");
}

// tools/list
{
  const r = await call(rpc("tools/list"));
  const tools = r.body.result.tools;
  const names = tools.map((t) => t.name).sort().join(",");
  ok(tools.length === 5 && names === "catalog_stats,get_quote,get_tool,list_categories,search_tools", "tools/list returns exactly the 5 directory tools");
  for (const t of tools) {
    const a = t.annotations || {};
    ok(typeof t.title === "string" && t.title.length > 0 && t.name.length <= 64, t.name + " has title and name <= 64");
    ok(a.readOnlyHint === true && a.destructiveHint === false && a.idempotentHint === true && typeof a.openWorldHint === "boolean", t.name + " has explicit readOnly/destructive/idempotent/openWorld hints");
    ok(a.openWorldHint === (t.name === "get_quote"), t.name + " openWorldHint is " + (t.name === "get_quote"));
    ok(t.inputSchema && t.inputSchema.additionalProperties === false, t.name + " inputSchema additionalProperties false");
    ok(t.outputSchema && t.outputSchema.type === "object", t.name + " has outputSchema");
    ok(typeof t.description === "string" && t.description.length > 20 && t.description.length < 400, t.name + " has a narrow description");
  }
  ok(TOOLS.length === 5, "exported TOOLS has 5");
}

// each tool with valid args
{
  const r = await call(tool("search_tools", { query: "domain" }));
  const s = r.body.result.structuredContent;
  ok(r.body.result.isError === false && s.returned === 10 && s.results.length === 10, "search_tools default limit 10");
  const first = s.results[0];
  ok(["name", "title", "summary", "price_usd", "asset", "networks", "http_route", "preview_url", "last_checked"].every((k) => k in first), "search_tools result has the required fields");
  ok(typeof first.price_usd === "string" && Array.isArray(first.networks) && first.networks.every((n) => /^[a-z0-9]+:/.test(n)), "price_usd is a decimal string and networks are CAIP-2");
  ok(r.body.result.content[0].text === JSON.stringify(s), "content text mirrors structuredContent");
  const r2 = await call(tool("search_tools", { category: "compliance", network: "base", max_price_usd: "0.01", limit: 25 }));
  const s2 = r2.body.result.structuredContent;
  ok(r2.body.result.isError === false && s2.returned <= 25 && s2.results.every((x) => x.category === "compliance" && Number(x.price_usd) <= 0.01 && x.networks.includes("eip155:8453")), "search_tools filters by category, network and max_price_usd");
  const r3 = await call(tool("search_tools", { limit: 25 }));
  ok(r3.body.result.structuredContent.returned === 25, "search_tools limit 25");
  ok(JSON.stringify(r3.body).length < 60000, "search_tools response stays small (" + JSON.stringify(r3.body).length + " bytes)");
}
{
  const r = await call(tool("get_tool", { name: "domain-trust" }));
  const s = r.body.result.structuredContent;
  ok(r.body.result.isError === false && s.name === "domain-trust" && s.price_usd === "0.05", "get_tool domain-trust");
  ok(Array.isArray(s.inputs) && s.inputs.some((i) => i.name === "domain" && i.required), "get_tool returns inputs");
  const byNetwork = Object.fromEntries(s.payment_options.map((o) => [o.network, o]));
  ok(s.pay_to === "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" && s.payment_options.length >= 2 && byNetwork["eip155:8453"]?.price === "0.05" && byNetwork["eip155:56"]?.price === "0.05" && (!byNetwork["eip155:42220"] || (byNetwork["eip155:42220"].price === "0.05" && byNetwork["eip155:42220"].network_name === "Celo")), "get_tool returns payTo and per-network prices (Base/Celo 6 decimals, BSC 18 decimals -> 0.05)");
  const u = await call(tool("get_tool", { name: "domain_trust" }));
  ok(u.body.result.structuredContent.name === "domain-trust", "get_tool accepts underscore MCP name");
}
{
  const r = await call(tool("list_categories", {}));
  const s = r.body.result.structuredContent;
  ok(r.body.result.isError === false && s.categories.length > 0 && s.categories.reduce((a, c) => a + c.tool_count, 0) === s.catalog_tool_count, "list_categories counts add up to the catalog");
  const r2 = await call(tool("catalog_stats", {}));
  const s2 = r2.body.result.structuredContent;
  ok(r2.body.result.isError === false && s2.tool_count === s.catalog_tool_count && s2.tool_count > 1000, "catalog_stats tool count matches catalog (" + s2.tool_count + ")");
  ok(typeof s2.price_usd_min === "string" && typeof s2.generated_at === "string" && s2.networks.some((n) => n.network === "eip155:8453"), "catalog_stats price range, networks, generated_at");
}

// get_quote with mocked upstream
const liveHeader = (() => {
  const challenge = { x402Version: 2, accepts: [
    { scheme: "exact", network: "eip155:8453", amount: "50000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" },
    { scheme: "exact", network: "eip155:56", amount: "50000000000000000", asset: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" },
  ] };
  return Buffer.from(JSON.stringify(challenge)).toString("base64");
})();
function mockFetch(status, headers = {}, body = "", log = []) {
  return async (url, init) => {
    log.push({ url, init });
    return new Response(body, { status, headers });
  };
}
{
  const log = [];
  const r = await call(tool("get_quote", { name: "domain-trust" }), { fetch: mockFetch(402, { "payment-required": liveHeader }, "{}", log) });
  const s = r.body.result.structuredContent;
  ok(r.body.result.isError === false && s.status === 402 && s.x402_version === 2, "get_quote decodes the 402 challenge");
  ok(s.accepts[0].price === "0.05" && s.accepts[0].network === "eip155:8453" && s.accepts[0].pay_to === "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2", "get_quote domain-trust: 0.05 USDC on eip155:8453, payTo matches");
  ok(s.accepts[1].price === "0.05" && s.accepts[1].network === "eip155:56", "get_quote BSC amount converted with 18 decimals");
  ok(s.payment_required_header === liveHeader && s.paid === false, "get_quote returns the raw PAYMENT-REQUIRED header");
  const h = log[0].init.headers;
  ok(log.length === 1 && log[0].url === "https://sipiteno.com/api/x402/domain-trust" && log[0].init.redirect === "manual", "get_quote makes ONE request, redirects manual");
  ok(!Object.keys(h).some((k) => /payment|authorization/i.test(k)), "get_quote never sends a payment or authorization header");
  const p = await call(tool("get_quote", { name: "injection-screen" }), { fetch: mockFetch(402, { "payment-required": liveHeader }, "{}", log) });
  ok(log[1].init.method === "POST" && p.body.result.isError === false, "get_quote uses POST for POST tools");
  const b = await call(tool("get_quote", { url: "https://sipiteno.com/api/x402/domain-trust?domain=example.com" }), { fetch: mockFetch(402, {}, JSON.stringify({ x402Version: 2, accepts: [{ scheme: "exact", network: "eip155:8453", amount: "50000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2" }] }), log) });
  ok(b.body.result.isError === false && b.body.result.structuredContent.challenge_source === "body" && b.body.result.structuredContent.tool === "domain-trust", "get_quote falls back to a v1 JSON body challenge");
}
ok(atomicToDecimal("10000000000000000", 18) === "0.01" && atomicToDecimal("5000", 6) === "0.005" && atomicToDecimal("1", 6) === "0.000001", "atomicToDecimal exact conversion");

// errors
{
  const r = await call("{not json");
  ok(r.code === 400 && r.body.error.code === -32700, "invalid JSON -> 400 / -32700");
  const r2 = await call(rpc("foo/bar"));
  ok(r2.body.error && r2.body.error.code === -32601, "unknown method -> -32601");
  const r3 = await call(tool("delete_everything", {}));
  ok(r3.body.error && r3.body.error.code === -32602 && /search_tools, get_tool, get_quote, list_categories, catalog_stats/.test(r3.body.error.message), "unknown tool -> -32602 listing valid tool names");
  const r4 = await call(tool("search_tools", { limit: "ten" }));
  ok(r4.body.result.isError === true && /"limit"/.test(r4.body.result.content[0].text), "invalid arg type -> isError naming the field");
  const r5 = await call(tool("search_tools", { bogus: 1 }));
  ok(r5.body.result.isError === true && /"bogus"/.test(r5.body.result.content[0].text), "unknown arg -> isError naming the field");
  const r6 = await call(tool("get_tool", {}));
  ok(r6.body.result.isError === true && /"name"/.test(r6.body.result.content[0].text), "missing required arg -> isError naming the field");
  const r7 = await call(tool("get_tool", { name: "does-not-exist" }));
  ok(r7.body.result.isError === true && r7.body.result.content[0].text === "No Sipiteno tool named does-not-exist. Use search_tools.", "unknown tool name in get_tool");
  let fetched = 0;
  const spy = async () => { fetched++; return new Response("", { status: 402 }); };
  const r8 = await call(tool("get_quote", { name: "does-not-exist" }), { fetch: spy });
  ok(r8.body.result.isError === true && /No Sipiteno tool named does-not-exist\. Use search_tools\./.test(r8.body.result.content[0].text) && fetched === 0, "unknown tool name in get_quote, no fetch");
  for (const u of ["https://127.0.0.1/api/x402/domain-trust", "https://10.0.0.1/", "https://[::1]/", "http://localhost/", "https://169.254.169.254/latest/meta-data"]) {
    const r = await call(tool("get_quote", { url: u }), { fetch: spy });
    ok(r.body.result.isError === true && fetched === 0, "private/local URL refused without fetch: " + u);
  }
  for (const u of ["https://example.com/api/x402/domain-trust", "https://sipiteno.com.evil.example/", "https://evil-sipiteno.com/", "http://sipiteno.com/api/x402/domain-trust", "https://sipiteno.com:8443/", "https://user@sipiteno.com/", "https://sipiteno.com/checkout"]) {
    const r = await call(tool("get_quote", { url: u }), { fetch: spy });
    ok(r.body.result.isError === true && fetched === 0, "non-sipiteno or unsafe URL refused without fetch: " + u);
  }
  const priv = await call(tool("get_quote", { name: "domain-trust" }), { fetch: spy, lookup: async () => [{ address: "10.1.2.3", family: 4 }] });
  ok(priv.body.result.isError === true && fetched === 0 && /public-address/.test(priv.body.result.content[0].text), "SSRF guard refuses sipiteno.com resolving to a private IP");
  const redir = await call(tool("get_quote", { name: "domain-trust" }), { fetch: mockFetch(302, { location: "http://127.0.0.1/" }) });
  ok(redir.body.result.isError === true && /redirect/i.test(redir.body.result.content[0].text), "redirect refused");
  const non402 = await call(tool("get_quote", { name: "domain-trust" }), { fetch: mockFetch(200, {}, "{}") });
  ok(non402.body.result.isError === true && /HTTP 200, not 402/.test(non402.body.result.content[0].text) && !/"price"/.test(JSON.stringify(non402.body.result.structuredContent)), "non-402 -> isError, no invented price");
  const to = await call(tool("get_quote", { name: "domain-trust" }), { fetch: async () => { const e = new Error("The operation was aborted due to timeout"); e.name = "TimeoutError"; throw e; } });
  ok(to.body.result.isError === true && /Timed out/.test(to.body.result.content[0].text), "upstream timeout -> isError");
  const badHdr = await call(tool("get_quote", { name: "domain-trust" }), { fetch: mockFetch(402, { "payment-required": "%%%garbage%%%" }, "{}") });
  ok(badHdr.body.result.isError === true && /not a valid x402 challenge/.test(badHdr.body.result.content[0].text), "invalid PAYMENT-REQUIRED header -> isError");
  const both = await call(tool("get_quote", { name: "domain-trust", url: "https://sipiteno.com/api/x402/domain-trust" }));
  ok(both.body.result.isError === true, "get_quote with both name and url -> isError");
  const none = await call(tool("get_quote", {}));
  ok(none.body.result.isError === true, "get_quote with neither name nor url -> isError");
  const cat = await call(tool("search_tools", { category: "no-such-category" }));
  ok(cat.body.result.isError === true && /list_categories/.test(cat.body.result.content[0].text), "unknown category -> actionable isError");
}

// openai challenge route
{
  const saved = process.env.OPENAI_APPS_CHALLENGE;
  delete process.env.OPENAI_APPS_CHALLENGE;
  let r = mkRes(); challengeHandler({ method: "GET", headers: {} }, r);
  ok(r.code === 404, "openai-apps-challenge returns 404 when env is unset");
  process.env.OPENAI_APPS_CHALLENGE = "test-token-123";
  r = mkRes(); challengeHandler({ method: "GET", headers: {} }, r);
  ok(r.code === 200 && r.text === "test-token-123" && /text\/plain/.test(r.h["content-type"]), "openai-apps-challenge returns the env token as plain text");
  if (saved === undefined) delete process.env.OPENAI_APPS_CHALLENGE; else process.env.OPENAI_APPS_CHALLENGE = saved;
}

// discovery docs and registry draft
{
  const wk = JSON.parse(fs.readFileSync("public/.well-known/mcp.json", "utf8"));
  ok(wk.endpoints.includes("https://sipiteno.com/mcp/directory") && wk.endpoints.includes("https://sipiteno.com/mcp"), "mcp.json lists /mcp/directory and keeps /mcp");
  const card = JSON.parse(fs.readFileSync("public/.well-known/mcp/directory/server-card.json", "utf8"));
  ok(card.serverInfo.name === "com.sipiteno/agent-directory" && card.tools.length === 5, "directory server card");
  const sd = JSON.parse(fs.readFileSync("server.directory.json", "utf8"));
  ok(sd.name === "com.sipiteno/agent-directory" && sd.remotes[0].url === "https://sipiteno.com/mcp/directory" && sd.description.length <= 100, "server.directory.json prepared, description <= 100 chars");
  const vj = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  ok(vj.rewrites.some((r) => r.source === "/mcp/directory" && r.destination === "/api/mcp-directory"), "rewrite /mcp/directory");
  ok(vj.rewrites.some((r) => r.source === "/mcp" && r.destination === "/api/mcp-x402") && vj.rewrites.some((r) => r.source === "/mcp-lite"), "existing /mcp and /mcp-lite rewrites unchanged");
}

// existing /mcp unchanged
{
  const full = toolList(false);
  const declared = Number(JSON.parse(fs.readFileSync("public/.well-known/mcp.json", "utf8")).tools);
  ok(full.length === declared, "/mcp tools/list returns declared " + declared + " tools (" + full.length + ")");
}

// Every successful result conforms to its declared top-level and nested output schema fields.
{
  const header = liveHeader;
  const calls = [["search_tools", { query: "domain", limit: 2 }], ["get_tool", { name: "domain-trust" }], ["get_quote", { name: "domain-trust" }], ["list_categories", {}], ["catalog_stats", {}]];
  const check = (schema, value, path, errs) => {
    if (!schema || value == null) return;
    if (Array.isArray(value)) { if (schema.items) value.forEach((v, i) => check(schema.items, v, path + "[" + i + "]", errs)); return; }
    if (typeof value === "object" && schema.properties) {
      for (const k of Object.keys(value)) {
        if (!(k in schema.properties)) { if (schema.additionalProperties === false) errs.push(path + "." + k); }
        else check(schema.properties[k], value[k], path + "." + k, errs);
      }
      for (const k of schema.required || []) if (!(k in value)) errs.push(path + "." + k + " missing");
    }
  };
  for (const [name, args] of calls) {
    const r = await call(tool(name, args), { fetch: mockFetch(402, { "payment-required": header }, "{}") });
    const errs = [];
    check(TOOLS.find((t) => t.name === name).outputSchema, r.body.result.structuredContent, name, errs);
    ok(r.body.result.isError === false && errs.length === 0, name + " structuredContent matches outputSchema " + JSON.stringify(errs));
  }
}

if (process.env.LIVE === "1") {
  const r = await call(tool("get_quote", { name: "domain-trust" }));
  const s = r.body.result.structuredContent;
  ok(r.body.result.isError === false && s.accepts[0].price === "0.05" && s.accepts[0].network === "eip155:8453", "LIVE get_quote domain-trust 0.05 on eip155:8453");
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

