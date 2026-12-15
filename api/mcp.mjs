// api/mcp.mjs - MCP (Model Context Protocol) streamable-HTTP endpoint exposing
// the Sipiteno x402 catalog to MCP clients (Claude, Cursor, AgentCore).
// JSON-RPC 2.0 over POST: initialize, tools/list, tools/call.
// tools/call runs the free -preview implementation of each tool (charged:false
// shape) so MCP clients can probe before paying over x402 on the REST side.
import { TOOLS } from "./x402/[tool].mjs";

// deterministic offline tools that are safe + useful via MCP without payment
const FEATURED = [
  "x402-agent-mpp-channel-cost",
  "x402-micropayments-price-floor",
  "x402-chain-coverage-cost",
  "x402-agent-approval-lag-cost",
  "x402-payer-risk-cost",
  "x402-agent-web-bot-auth-cost",
  "x402-agent-llm-spend-cost",
  "x402-agent-notion-cost",
  "x402-agent-analytics-cost",
  "x402-agent-database-cost",
  "x402-gas-fees",
  "x402-store-check",
];

function jsonSchemaFor(t) {
  const props = {};
  for (const [k, v] of Object.entries(t.params || {})) props[k] = { type: "string", description: v.description || k };
  return { type: "object", properties: props, required: t.required || [] };
}

function toolEntry(t) {
  return {
    name: t.slug,
    description: (t.description || t.serviceName).slice(0, 300),
    inputSchema: jsonSchemaFor(t),
    _links: {
      paid: "https://sipiteno.com" + t.path,
      preview: "https://sipiteno.com" + t.path + "-preview",
    },
  };
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    // Streamable HTTP servers answer GET with 405 unless they offer SSE
    res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "POST only (JSON-RPC 2.0). See https://sipiteno.com/llms.txt" } });
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" } });
    return;
  }
  let msg;
  try {
    msg = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  const { id, method, params } = msg || {};
  const ok = (result) => res.status(200).json({ jsonrpc: "2.0", id: id ?? null, result });

  if (method === "initialize") {
    return ok({
      protocolVersion: (params && params.protocolVersion) || "2025-06-18",
      capabilities: { tools: { listChanged: false } },
      serverInfo: {
        name: "sipiteno-x402-catalog",
        title: "Sipiteno x402 Catalog",
        version: "1.0.0",
      },
      instructions:
        "533 machine-payable tools on Base, $0.002 per call in USDC via x402 (dual MPP). tools/list returns featured tools; tools/call runs the free preview implementation so you can probe the response shape before paying. Paid calls: GET https://sipiteno.com/api/x402/<slug>?params - respond to the 402 challenge. Full catalog: https://sipiteno.com/llms.txt",
    });
  }
  if (method === "notifications/initialized") return res.status(202).end();
  if (method === "ping") return ok({});
  if (method === "tools/list") {
    const tools = FEATURED.map((s) => TOOLS[s]).filter(Boolean).map(toolEntry);
    return ok({ tools });
  }
  if (method === "tools/call") {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    const t = TOOLS[name];
    if (!t) {
      return res.status(200).json({ jsonrpc: "2.0", id: id ?? null, error: { code: -32602, message: `Unknown tool: ${name}. Use tools/list.` } });
    }
    const check = t.validate(args);
    if (!check.ok) {
      return res.status(200).json({ jsonrpc: "2.0", id: id ?? null, error: { code: -32602, message: check.error } });
    }
    try {
      const out = t.run(check.value);
      return ok({
        content: [
          {
            type: "text",
            text: JSON.stringify({ ...out, charged: false, would_charge: true, paid_endpoint: "https://sipiteno.com" + t.path, price_usdc: t.priceLabel || "0.002" }, null, 2),
          },
        ],
        isError: false,
      });
    } catch (e) {
      return res.status(200).json({ jsonrpc: "2.0", id: id ?? null, error: { code: -32603, message: String(e.message || e).slice(0, 200) } });
    }
  }
  return res.status(200).json({ jsonrpc: "2.0", id: id ?? null, error: { code: -32601, message: `Method not found: ${method}` } });
}
