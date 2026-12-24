// Skills extension + discovery files. Run: node tests-x402/test-mcp-skills.mjs
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import handler, { handleRpc, toolList } from "../api/mcp-x402.mjs";
import {
  SKILL_FRONTMATTER,
  SKILL_HTTP_URL,
  SKILL_MD,
  SKILL_NAME,
  SKILL_URI,
  SKILLS_EXTENSION_ID,
  skillManifestEntry,
} from "../api/_lib/mcp-skills.mjs";

const REQUIRED_SKILL_MD = `---
name: sipiteno-prechecks
description: Run a Sipiteno pre-check before an agent pays, signs, or trusts something. Covers picking the right paid tool, using the free preview first, reading the x402 and MPP 402 challenge, and never paying twice on a retry.
---

# Sipiteno pre-checks

Use this skill when a user or agent is about to sign a transaction, pay an invoice, trust a domain, install a package, or pay an unfamiliar x402 endpoint.

## Steps

1. Pick the tool. Call the free MCP tool \`list_tools_pricing\` on https://sipiteno.com/mcp to see tool names and prices.
2. Preview first. Every paid endpoint has a free preview at \`/api/x402/<slug>-preview\`. Use it to confirm the input is valid before paying.
3. Call the paid tool. An unpaid call returns HTTP 402 with a \`PAYMENT-REQUIRED\` header (x402 v2, USDC on Base and BSC) and a \`WWW-Authenticate: Payment\` header (MPP, method tempo). Pay with whichever rail your wallet supports, then retry the same request with the payment.
4. Read the verdict. Tools such as \`sign_or_stop\` return allow, warn or block with reasons. Do not act on a warn or block without telling the user.
5. Retry safely. If a paid call times out, retry with the same payment proof instead of paying again.

## Useful starting points

- \`sign_or_stop\`: before signing any Base transaction or EIP-712 payload. $0.01, never charged without a verdict, 20 free per wallet per day via sign-in-with-x.
- \`source_search\`: citable search over Wikipedia, Crossref and OpenAlex. $0.005, charged only when enough results contain the query terms.

## Limits

- These are checks, not legal, tax or financial advice.
- Prices come from the live 402 challenge. Trust the challenge, not this file.
`;

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: undefined, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }
const rpc = async (body) => { const res = mkRes(); await handler({ method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body }, res); return res; };

function vercelHeaders(source) {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
  const block = (vercel.headers || []).find((h) => h.source === source);
  const out = {};
  for (const h of block?.headers || []) out[h.key.toLowerCase()] = h.value;
  return out;
}

ok(SKILL_MD === REQUIRED_SKILL_MD, "canonical SKILL.md bytes match the required markdown");
ok(!SKILL_MD.includes("\u2014") && !SKILL_MD.includes("—"), "SKILL.md has zero em dashes");

const diskSkill = readFileSync("public/SKILL.md", "utf8");
ok(diskSkill === SKILL_MD, "public/SKILL.md matches canonical skill bytes");
ok(diskSkill.startsWith("---\nname: sipiteno-prechecks\n"), "SKILL.md begins with required frontmatter");
ok(diskSkill.includes(SKILL_FRONTMATTER.description), "SKILL.md frontmatter description is present");

const skillHeaders = vercelHeaders("/SKILL.md");
ok(skillHeaders["content-type"] === "text/markdown; charset=utf-8", "vercel.json serves /SKILL.md as text/markdown; charset=utf-8");
ok(skillHeaders["access-control-allow-origin"] === "*", "vercel.json sets CORS * on /SKILL.md");

const wellKnownHeaders = vercelHeaders("/.well-known/(.*)");
ok(wellKnownHeaders["access-control-allow-origin"] === "*", "vercel.json sets CORS * on /.well-known/*");

const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
ok((vercel.rewrites || []).some((r) => r.source === "/mcp" && r.destination === "/api/mcp-x402"), "/mcp rewrites to /api/mcp-x402 so both surfaces share one MCP handler");

const wellKnown = JSON.parse(readFileSync("public/.well-known/mcp.json", "utf8"));
const liveCount = toolList().length;
ok(String(wellKnown.tools) === String(liveCount), `mcp.json tools ${wellKnown.tools} matches live tools/list ${liveCount}`);
ok(wellKnown.skill === SKILL_HTTP_URL, "mcp.json references https://sipiteno.com/SKILL.md");
const rails = JSON.stringify(wellKnown.paymentRails || wellKnown);
ok(/eip155:8453/.test(rails) && /Base/.test(rails), "mcp.json lists x402 USDC on Base");
ok(/eip155:56/.test(rails) && /BSC/.test(rails), "mcp.json lists x402 USDC on BSC");
ok(/MPP/.test(rails) && /tempo/i.test(rails), "mcp.json lists MPP Tempo");
ok(!/"tools": "641"/.test(JSON.stringify(wellKnown)), "mcp.json no longer hardcodes 641");
ok(!JSON.stringify(wellKnown).includes("\u2014"), "mcp.json has zero em dashes");
ok(liveCount >= 661, `live MCP catalog is 660+ paid plus free list_tools_pricing, got ${liveCount}`);

await new Promise((resolve, reject) => {
  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/SKILL.md") {
      res.writeHead(200, {
        "Content-Type": skillHeaders["content-type"],
        "Access-Control-Allow-Origin": skillHeaders["access-control-allow-origin"],
      });
      res.end(diskSkill);
      return;
    }
    if (req.method === "GET" && req.url === "/.well-known/mcp.json") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": wellKnownHeaders["access-control-allow-origin"],
      });
      res.end(readFileSync("public/.well-known/mcp.json"));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(0, "127.0.0.1", async () => {
    try {
      const { port } = server.address();
      const skillRes = await fetch(`http://127.0.0.1:${port}/SKILL.md`);
      const skillBody = await skillRes.text();
      ok(skillRes.status === 200, "GET /SKILL.md returns 200");
      ok(String(skillRes.headers.get("content-type") || "").includes("text/markdown"), "GET /SKILL.md Content-Type is text/markdown");
      ok(skillRes.headers.get("access-control-allow-origin") === "*", "GET /SKILL.md CORS is *");
      ok(skillBody === REQUIRED_SKILL_MD && skillBody.includes("name: sipiteno-prechecks") && skillBody.includes("# Sipiteno pre-checks"), "GET /SKILL.md returns frontmatter and required content");

      const mcpRes = await fetch(`http://127.0.0.1:${port}/.well-known/mcp.json`);
      const mcpBody = await mcpRes.json();
      ok(mcpRes.status === 200, "GET /.well-known/mcp.json returns 200");
      ok(String(mcpBody.tools) === String(liveCount) && String(mcpBody.tools) !== "641", "GET /.well-known/mcp.json returns the live tool count");
      const liveRails = JSON.stringify(mcpBody.paymentRails || []);
      ok(/Base/.test(liveRails) && /BSC/.test(liveRails) && /MPP/.test(liveRails) && /tempo/i.test(liveRails), "GET /.well-known/mcp.json lists Base USDC, BSC USDC, and MPP Tempo");
    } catch (err) {
      reject(err);
      return;
    } finally {
      server.close();
    }
    resolve();
  });
});

async function assertSkillsSurface(label) {
  let r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  const caps = r.body.result.capabilities;
  ok(r.body.jsonrpc === "2.0" && r.body.id === 1 && r.body.result, `${label} initialize is JSON-RPC 2.0`);
  ok(caps.tools && caps.resources && caps.resources.listChanged === false, `${label} initialize declares resources.listChanged false`);
  ok(caps.extensions && caps.extensions[SKILLS_EXTENSION_ID] && typeof caps.extensions[SKILLS_EXTENSION_ID] === "object", `${label} initialize declares io.modelcontextprotocol/skills`);

  r = await rpc({ jsonrpc: "2.0", id: 2, method: "resources/list" });
  const listedResource = (r.body.result.resources || []).find((x) => x.uri === SKILL_URI);
  ok(listedResource && listedResource.name === SKILL_NAME && listedResource.mimeType === "text/markdown" && listedResource.description === SKILL_FRONTMATTER.description, `${label} resources/list exposes skill://sipiteno-prechecks/SKILL.md`);

  r = await rpc({ jsonrpc: "2.0", id: 3, method: "resources/read", params: { uri: SKILL_URI } });
  ok(r.body.result.contents[0].uri === SKILL_URI && r.body.result.contents[0].text === SKILL_MD && r.body.result.contents[0].mimeType === "text/markdown", `${label} resources/read returns exact SKILL.md`);

  r = await rpc({ jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri: "skill://missing/SKILL.md" } });
  ok(r.body.error && r.body.error.code === -32602 && /skill:\/\/missing\/SKILL\.md/.test(r.body.error.message), `${label} unknown skill URI -> -32602`);

  r = await rpc({ jsonrpc: "2.0", id: 5, method: "skills/list", params: {} });
  const listed = r.body.result.skills[0];
  const manifest = skillManifestEntry();
  ok(listed.uri === SKILL_URI && listed.frontmatter.name === "sipiteno-prechecks", `${label} skills/list returns the prechecks skill`);
  ok(listed.resources[0].digest === manifest.digest && listed.resources[0].size === manifest.size, `${label} skills/list manifest digest and size match served bytes`);

  r = await rpc({ jsonrpc: "2.0", id: 6, method: "skills/get", params: { uri: SKILL_URI } });
  ok(r.body.result.skill.uri === SKILL_URI, `${label} skills/get returns the skill entry`);
  r = await rpc({ jsonrpc: "2.0", id: 7, method: "skills/get", params: { uri: "skill://missing/SKILL.md" } });
  ok(r.body.error && r.body.error.code === -32602, `${label} unknown skill -> -32602`);

  r = await rpc({ jsonrpc: "2.0", id: 8, method: "tools/list" });
  ok(r.body.result.tools.length === liveCount && r.body.result.tools[0].name === "list_tools_pricing", `${label} tools/list still returns the live catalog`);
  r = await rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "list_tools_pricing", arguments: {} } });
  ok(!r.body.result.isError && r.body.result.structuredContent.tools.length >= 300, `${label} tools/call list_tools_pricing still works`);

  r = await rpc("{not json");
  ok(r.code === 400 && r.body.error.code === -32700, `${label} malformed JSON still returns -32700`);

  const opt = mkRes();
  await handler({ method: "OPTIONS", headers: {} }, opt);
  ok(opt.code === 204 && opt.h["access-control-allow-origin"] === "*", `${label} OPTIONS CORS remains intact`);
}

await assertSkillsSurface("/mcp");
await assertSkillsSurface("/api/mcp-x402");

const ping = await handleRpc({ jsonrpc: "2.0", id: 10, method: "ping" });
ok(ping.result && Object.keys(ping.result).length === 0, "ping still works");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
