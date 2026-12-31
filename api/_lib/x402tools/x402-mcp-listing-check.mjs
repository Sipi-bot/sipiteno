import { wrapFetch } from "../ssrf-guard.mjs";
// x402-mcp-listing-check: grade any MCP server on agent discoverability.
// Dec 2026 signal: Google launched an Agent Registry and buyers pre-check
// remote MCP servers before connecting - a server that fails the JSON-RPC
// initialize handshake or returns no tools/list is skipped by assistants and
// by directories. Deterministic probe: tries common MCP paths, performs an
// initialize handshake, calls tools/list, reports protocol version, server
// info, tool count and naming. $0.002 USDC on Base.

const PATHS = ["/mcp", "/api/mcp-x402", "/api/mcp", "/mcp-x402", "/.well-known/mcp"];

export const mcpListingCheckTool = {
  slug: "x402-mcp-listing-check",
  path: "/api/x402/x402-mcp-listing-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno MCP Listing Check",
  tags: ["x402", "security", "apis"],
  description:
    "x402-mcp-listing-check: Grade any MCP server on agent discoverability. Probes common MCP paths, performs the JSON-RPC initialize handshake, calls tools/list and grades: reachable path, valid initialize response with protocolVersion and serverInfo, tools/list with unique names, and a non-empty catalog. Directories and assistants like Google's Agent Registry skip servers that fail these. Score 0-100 with one fix per miss. $0.002 USDC on Base.",
  params: {
    url: { description: "MCP server origin, e.g. example.com - common MCP paths are probed" },
  },
  required: ["url"],
  exampleQuery: {
    url: "sipiteno.com",
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "number" },
      grade: { type: "string" },
      mcp_path: { type: "string" },
      protocol_version: { type: "string" },
      server_name: { type: "string" },
      tool_count: { type: "number" },
      checks: { type: "array", items: { type: "object" } },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["url", "score", "grade", "mcp_path", "protocol_version", "server_name", "tool_count", "checks", "fixes", "checked_at"],
  },
  outputExample: {
    url: "https://example.com",
    score: 45,
    grade: "D",
    mcp_path: "/mcp",
    protocol_version: "2025-06-18",
    server_name: "example-tools",
    tool_count: 0,
    checks: [
      { key: "server_reachable", present: true, weight: 25 },
      { key: "initialize_handshake", present: true, weight: 25 },
      { key: "tools_listed", present: false, weight: 25 },
      { key: "unique_names", present: false, weight: 15 },
      { key: "server_info_declared", present: true, weight: 10 },
    ],
    fixes: ["Return a non-empty tools array from tools/list - agents skip empty servers."],
    checked_at: "2026-12-16T12:00:00.000Z",
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  validate(q) {
    const url = typeof q?.url === "string" ? q.url.trim() : "";
    if (!url) return { ok: false, error: "missing_url", hint: "send url= with a seller domain, e.g. url=example.com" };
    let origin = url;
    if (!/^https?:\/\//i.test(origin)) origin = "https://" + origin;
    try {
      const u = new URL(origin);
      if (!u.hostname.includes(".")) return { ok: false, error: "invalid_url", hint: "hostname must contain a dot" };
      return { ok: true, value: { url: u.origin } };
    } catch {
      return { ok: false, error: "invalid_url", hint: "url must parse" };
    }
  },
  async rpc(_f, base, method, params) {
    const r = await _f(base, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(5000),
    });
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch {
      const line = text.split("\n").find(l => l.startsWith("data:"));
      if (line) { try { j = JSON.parse(line.slice(5).trim()); } catch { /* sse garbage */ } }
    }
    return j;
  },
  async run(v, ctx) {
    const _f = wrapFetch(ctx?.fetch || fetch);
    const defs = [
      { key: "server_reachable", weight: 25, fix: "Serve MCP at a standard path (/mcp or /api/mcp) so directories can find it." },
      { key: "initialize_handshake", weight: 25, fix: "Answer the JSON-RPC initialize method with a result containing protocolVersion - agents abort without it." },
      { key: "server_info_declared", weight: 10, fix: "Return serverInfo (name and version) in the initialize result - registries index by it." },
      { key: "tools_listed", weight: 25, fix: "Return a non-empty tools array from tools/list - agents skip empty servers." },
      { key: "unique_names", weight: 15, fix: "Give every tool a unique name - duplicates break assistant tool routing." },
    ];
    const present = { server_reachable: false, initialize_handshake: false, server_info_declared: false, tools_listed: false, unique_names: false };
    let mcpPath = "", protocolVersion = "", serverName = "", toolCount = 0;
    for (const p of PATHS) {
      const base = v.url + p;
      let init;
      try { init = await this.rpc(_f, base, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "sipiteno-listing-check", version: "1.0" } }); } catch { continue; }
      const result = init && init.result;
      if (!result) continue;
      present.server_reachable = true;
      mcpPath = p;
      present.initialize_handshake = !!result.protocolVersion;
      if (result.protocolVersion) protocolVersion = String(result.protocolVersion);
      const info = result.serverInfo || {};
      present.server_info_declared = !!(info && info.name);
      if (info && info.name) serverName = String(info.name);
      let list = null;
      try { list = await this.rpc(_f, base, "tools/list", {}); } catch { /* keep init findings */ }
      const tools = list && list.result && Array.isArray(list.result.tools) ? list.result.tools : null;
      if (tools && tools.length) {
        present.tools_listed = true;
        toolCount = tools.length;
        const names = tools.map(t => t && t.name).filter(Boolean);
        present.unique_names = names.length > 0 && new Set(names).size === names.length;
      } else if (tools) {
        present.tools_listed = false;
      }
      break;
    }
    let score = 0;
    const fixes = [];
    const checks = defs.map(d => {
      if (present[d.key]) score += d.weight; else fixes.push(d.fix);
      return { key: d.key, present: present[d.key], weight: d.weight };
    });
    return {
      ok: true,
      result: {
        url: v.url,
        score,
        grade: this.gradeOf(score),
        mcp_path: mcpPath || "(none found)",
        protocol_version: protocolVersion || "(none)",
        server_name: serverName || "(none)",
        tool_count: toolCount,
        checks,
        fixes,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
