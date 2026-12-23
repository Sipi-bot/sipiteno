// Skills extension + discovery files. Run: node tests-x402/test-mcp-skills.mjs
import { readFileSync } from "node:fs";
import handler, { handleRpc, toolList } from "../api/mcp-x402.mjs";
import {
  SKILL_HTTP_URL,
  SKILL_MD,
  SKILL_URI,
  SKILLS_EXTENSION_ID,
  skillManifestEntry,
} from "../api/_lib/mcp-skills.mjs";

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };
function mkRes() { return { code: 0, h: {}, body: undefined, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader(k, v) { this.h[k.toLowerCase()] = v; } }; }
const rpc = async (body) => { const res = mkRes(); await handler({ method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body }, res); return res; };

const diskSkill = readFileSync("public/SKILL.md", "utf8");
ok(diskSkill === SKILL_MD, "public/SKILL.md matches canonical skill bytes");
ok(diskSkill.startsWith("---\nname: sipiteno-prechecks\n"), "SKILL.md begins with required frontmatter");

const wellKnown = JSON.parse(readFileSync("public/.well-known/mcp.json", "utf8"));
const liveCount = toolList().length;
ok(String(wellKnown.tools) === String(liveCount), `mcp.json tools ${wellKnown.tools} matches live tools/list ${liveCount}`);
ok(wellKnown.skill === SKILL_HTTP_URL, "mcp.json references https://sipiteno.com/SKILL.md");
const rails = JSON.stringify(wellKnown.paymentRails || wellKnown);
ok(/eip155:8453/.test(rails) && /Base/.test(rails), "mcp.json lists x402 USDC on Base");
ok(/eip155:56/.test(rails) && /BSC/.test(rails), "mcp.json lists x402 USDC on BSC");
ok(/MPP/.test(rails) && /tempo/i.test(rails), "mcp.json lists MPP Tempo");
ok(!/"tools": "641"/.test(JSON.stringify(wellKnown)), "mcp.json no longer hardcodes 641");

let r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
const caps = r.body.result.capabilities;
ok(caps.tools && caps.resources, "initialize declares tools and resources");
ok(caps.extensions && caps.extensions[SKILLS_EXTENSION_ID], "initialize declares io.modelcontextprotocol/skills");

r = await rpc({ jsonrpc: "2.0", id: 2, method: "resources/list" });
ok(Array.isArray(r.body.result.resources) && r.body.result.resources.some((x) => x.uri === SKILL_URI && x.mimeType === "text/markdown"), "resources/list exposes skill://sipiteno-prechecks/SKILL.md");

r = await rpc({ jsonrpc: "2.0", id: 3, method: "resources/read", params: { uri: SKILL_URI } });
ok(r.body.result.contents[0].text === SKILL_MD && r.body.result.contents[0].mimeType === "text/markdown", "resources/read returns exact SKILL.md");

r = await rpc({ jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri: "skill://missing/SKILL.md" } });
ok(r.body.error && r.body.error.code === -32602, "unknown resource -> -32602");

r = await rpc({ jsonrpc: "2.0", id: 5, method: "skills/list", params: {} });
const listed = r.body.result.skills[0];
const manifest = skillManifestEntry();
ok(listed.uri === SKILL_URI && listed.frontmatter.name === "sipiteno-prechecks", "skills/list returns the prechecks skill");
ok(listed.resources[0].digest === manifest.digest && listed.resources[0].size === manifest.size, "skills/list manifest digest and size match served bytes");

r = await rpc({ jsonrpc: "2.0", id: 6, method: "skills/get", params: { uri: SKILL_URI } });
ok(r.body.result.skill.uri === SKILL_URI, "skills/get returns the skill entry");
r = await rpc({ jsonrpc: "2.0", id: 7, method: "skills/get", params: { uri: "skill://missing/SKILL.md" } });
ok(r.body.error && r.body.error.code === -32602, "unknown skill -> -32602");

r = await rpc({ jsonrpc: "2.0", id: 8, method: "tools/list" });
ok(r.body.result.tools.length === liveCount && r.body.result.tools[0].name === "list_tools_pricing", "tools/list still returns the live catalog");
r = await rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "list_tools_pricing", arguments: {} } });
ok(!r.body.result.isError && r.body.result.structuredContent.tools.length >= 300, "tools/call list_tools_pricing still works");

const ping = await handleRpc({ jsonrpc: "2.0", id: 10, method: "ping" });
ok(ping.result && Object.keys(ping.result).length === 0, "ping still works");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
