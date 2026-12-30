// sync-mcp-discovery.mjs: keep /.well-known/mcp.json and /SKILL.md aligned with
// the live MCP tool registry (api/mcp-x402.mjs toolList) and the canonical skill bytes.
import { writeFileSync } from "node:fs";
import { toolList } from "../api/mcp-x402.mjs";
import { SKILL_HTTP_URL, SKILL_MD } from "../api/_lib/mcp-skills.mjs";
import { sliceDiscovery } from "../api/_lib/mcp-slices.mjs";

const tools = toolList();
const paid = tools.length - 1;
const slices = sliceDiscovery();
const doc = {
  name: "Sipiteno x402 tools",
  endpoint: "https://sipiteno.com/api/mcp-x402",
  endpoints: ["https://sipiteno.com/mcp", "https://sipiteno.com/api/mcp-x402", "https://sipiteno.com/mcp/directory"],
  slices: slices.slices.map((s) => ({ id: s.id, url: s.url, tool_count: s.tool_count, name: s.name, ...(s.docs ? { docs: s.docs } : {}) })),
  slices_discovery: "https://sipiteno.com/api/mcp/slices",
  transport: "streamable-http",
  websiteUrl: "https://sipiteno.com",
  description: `${tools.length} MCP tools (${paid} pay-per-call APIs plus free list_tools_pricing) for agents. Pay with x402 v2 USDC on Base or BSC, or MPP Tempo. Free preview on every paid tool before paying. Skill: ${SKILL_HTTP_URL}`,
  tools: String(tools.length),
  auth: "x402 v2 PAYMENT-SIGNATURE or MPP Payment credential (no API keys)",
  skill: SKILL_HTTP_URL,
  paymentRails: [
    { protocol: "x402", version: 2, asset: "USDC", network: "eip155:8453", chain: "Base" },
    { protocol: "x402", version: 2, asset: "USDC", network: "eip155:56", chain: "BSC" },
    { protocol: "MPP", method: "tempo", header: "WWW-Authenticate: Payment" },
  ],
};

writeFileSync("public/SKILL.md", SKILL_MD);
writeFileSync("public/.well-known/mcp.json", JSON.stringify(doc, null, 2) + "\n");
console.log(`mcp discovery: ${tools.length} tools, skill ${SKILL_HTTP_URL}`);
