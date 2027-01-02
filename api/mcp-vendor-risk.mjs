import { clientIpForVerifyLimit } from "./_lib/verify-fail-limit.mjs";
// Streamable-HTTP handler for the vendor-risk MCP. GET serves the human docs page.
import { SUPPORTED_VERSIONS } from "./mcp-x402.mjs";
import { handleVendorRiskRpc } from "./_lib/mcp-vendor-risk.mjs";
import { VENDOR_RISK_DOCS_HTML } from "./_lib/mcp-vendor-risk-docs.mjs";

const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export default async function handler(req, res, deps = {}) {
  const requestStartedAt = deps.requestStartedAt ?? Date.now();
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method === "GET") {
    const accept = String((req.headers && (req.headers.accept || req.headers.Accept)) || "");
    if (accept.includes("application/json") && !accept.includes("text/html")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(200).json({
        ok: true,
        server: "sipiteno-vendor-risk-mcp",
        transport: "mcp-streamable-http",
        endpoint: "https://sipiteno.com/mcp/vendor-risk",
        method: "POST",
        docs: "https://sipiteno.com/mcp/vendor-risk",
        preview: "Unpaid tools/call returns a free preview",
      });
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).end(VENDOR_RISK_DOCS_HTML);
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    res.setHeader("Content-Type", "application/json");
    return res.status(405).json(rpcError(null, -32000, "Method not allowed. POST JSON-RPC to https://sipiteno.com/mcp/vendor-risk (MCP streamable HTTP)."));
  }
  const ctype = String((req.headers && (req.headers["content-type"] || req.headers["Content-Type"])) || "").toLowerCase();
  if (ctype && !ctype.includes("application/json")) {
    res.setHeader("Content-Type", "application/json");
    return res.status(415).json(rpcError(null, -32000, "Unsupported Media Type. POST application/json."));
  }
  const proto = String((req.headers && (req.headers["mcp-protocol-version"] || req.headers["MCP-Protocol-Version"])) || "").trim();
  if (proto && !SUPPORTED_VERSIONS.includes(proto)) {
    res.setHeader("Content-Type", "application/json");
    return res.status(400).json(rpcError(null, -32000, `Unsupported MCP-Protocol-Version: ${proto}`));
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
  const rpcDeps = { ...deps, verifyClientIp: clientIpForVerifyLimit(req), requestStartedAt, authorization: (req.headers && (req.headers.authorization || req.headers.Authorization)) || deps.authorization };
  for (const m of msgs) { const r = await handleVendorRiskRpc(m, rpcDeps); if (r) out.push(r); }
  if (!out.length) return res.status(202).end();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(200).json(batch ? out : out[0]);
}
