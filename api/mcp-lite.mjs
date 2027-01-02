import { clientIpForVerifyLimit } from "./_lib/verify-fail-limit.mjs";
// Claude-directory lite MCP surface: same stateless streamable-HTTP JSON-RPC as
// /mcp, but tools/list and tools/call restricted to the LITE flagship subset so
// the whole listing stays under Anthropic's 250 KB directory cap.
import { handleRpc } from "./mcp-x402.mjs";

const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export default async function handler(req, res, deps = {}) {
  deps = { ...deps, verifyClientIp: clientIpForVerifyLimit(req) };
  const requestStartedAt = deps.requestStartedAt ?? Date.now();
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json(rpcError(null, -32000, "Method not allowed. POST JSON-RPC to https://sipiteno.com/mcp-lite (MCP streamable HTTP, lite tool surface)."));
  }
  const ctype = String((req.headers && (req.headers["content-type"] || req.headers["Content-Type"])) || "").toLowerCase();
  if (ctype && !ctype.includes("application/json")) {
    res.setHeader("Content-Type", "application/json");
    return res.status(415).json(rpcError(null, -32000, "Unsupported Media Type. POST application/json."));
  }
  const parseFail = () => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(400).json(rpcError(null, -32700, "Parse error"));
  };
  let body;
  try { body = req.body; } catch { return parseFail(); }
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { return parseFail(); } }
  if (Buffer.isBuffer && Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf-8")); } catch { return parseFail(); } }
  if (body == null) return parseFail();
  const batch = Array.isArray(body);
  const msgs = batch ? body : [body];
  if (!msgs.length) {
    res.setHeader("Content-Type", "application/json");
    return res.status(400).json(rpcError(null, -32600, "Invalid Request"));
  }
  const out = [];
  const rpcDeps = { ...deps, requestStartedAt, authorization: (req.headers && (req.headers.authorization || req.headers.Authorization)) || deps.authorization };
  for (const m of msgs) { const r = await handleRpc(m, rpcDeps, true); if (r) out.push(r); }
  if (!out.length) return res.status(202).end();
  res.setHeader("Content-Type", "application/json");
  return res.status(200).json(batch ? out : out[0]);
}
