import assert from "node:assert/strict";
import { mcpListingCheckTool as t } from "../api/_lib/x402tools/x402-mcp-listing-check.mjs";

const ok = (c, n) => { assert.ok(c, "FAIL " + n); console.log("PASS", n); };

ok(t.slug === "x402-mcp-listing-check", "slug");
ok(t.priceAtomic === 2000 && t.priceLabel === "0.002", "price");
ok(typeof t.description === "string" && t.description.length <= 500, "desc <=500: " + t.description.length);
ok(t.description.startsWith("x402-mcp-listing-check"), "desc opens with slug");

ok(!t.validate({}).ok, "missing url rejected");
ok(!t.validate({ url: "localhost" }).ok, "dotless rejected");
ok(t.validate({ url: "acme.com" }).value.url === "https://acme.com", "bare domain normalized");

// healthy server at /mcp: SSE-wrapped tools/list response
const healthy = async (url, opts) => {
  const body = JSON.parse(opts.body);
  const base = "https://good.com/mcp";
  if (url !== base) throw new Error("skip path " + url);
  if (body.method === "initialize") {
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18", serverInfo: { name: "good-tools", version: "1.0" }, capabilities: {} } }), { status: 200 });
  }
  const sse = "event: message\ndata: " + JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [{ name: "a" }, { name: "b" }] } }) + "\n\n";
  return new Response(sse, { status: 200 });
};
let r = await t.run({ url: "https://good.com" }, { fetch: healthy });
ok(r.result.mcp_path === "/mcp", "path /mcp found");
ok(r.result.protocol_version === "2025-06-18" && r.result.server_name === "good-tools", "handshake read");
ok(r.result.tool_count === 2, "tools counted via SSE");
ok(r.result.score === 100 && r.result.grade === "A", "healthy -> 100/A, got " + r.result.score);

// reachable but empty tools list
const empty = async (url, opts) => {
  const body = JSON.parse(opts.body);
  if (body.method === "initialize") return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "1", serverInfo: { name: "x" } } }), { status: 200 });
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } }), { status: 200 });
};
let r2 = await t.run({ url: "https://empty.com" }, { fetch: empty });
ok(r2.result.tool_count === 0 && r2.result.score === 60, "empty tools -> 60, got " + r2.result.score);
ok(r2.result.fixes.some(f => /non-empty tools array/.test(f)), "empty fix offered");

// duplicate tool names
const dup = async (url, opts) => {
  const body = JSON.parse(opts.body);
  if (body.method === "initialize") return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "1", serverInfo: { name: "x" } } }), { status: 200 });
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [{ name: "a" }, { name: "a" }] } }), { status: 200 });
};
let r3 = await t.run({ url: "https://dup.com" }, { fetch: dup });
ok(r3.result.checks.find(c => c.key === "unique_names").present === false, "duplicates flagged");
ok(r3.result.score === 85, "dup names -> 85, got " + r3.result.score);

// no MCP server at all
const none = async () => { throw new Error("nope"); };
let r4 = await t.run({ url: "https://off.com" }, { fetch: none });
ok(r4.result.score === 0 && r4.result.grade === "F", "no server -> 0/F");
ok(r4.result.mcp_path === "(none found)", "honest path");

// rpc error body (j null) treated as skip
const errBody = async () => new Response("not json", { status: 500 });
let r5 = await t.run({ url: "https://err.com" }, { fetch: errBody });
ok(r5.result.score === 0, "error body -> 0");

ok(t.exampleQuery.url === "sipiteno.com", "exampleQuery");
ok(t.outputExample.checks.length === 5, "outputExample shape");

console.log("ALL-13-PASS");
