// Local MCP-shaped wrapper for Source Search. Draft only — not deployed.
// tools/call source_search_preview (and source_search in preview mode) hits the
// protected Vercel preview via `vercel curl`. Never sends a payment header or
// copies credentials. Default preview: sipiteno-mqf7rfuay (6 Dec 2026).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";

export const PREVIEW = process.env.PREVIEW || "https://sipiteno-mqf7rfuay-sipiteno.vercel.app";
export const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
// CWD must exist or spawn() fails with a misleading ENOENT on the binary.
const DEFAULT_CWD = "/workspace/x402-api-factory-20261204/sipiteno-search";
const CWD = existsSync(DEFAULT_CWD) && statSync(DEFAULT_CWD).isDirectory() ? DEFAULT_CWD : process.cwd();

export function vercelCurl(url, headers = {}, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const args = ["vercel", "curl", url, "--scope", "sipiteno", "--", "-s", "-m", "80", "-w", "\nHTTP %{http_code}\n", "-H", "Accept: application/json", "-H", "User-Agent: sipiteno-mcp-preview-wrapper/0.1"];
    for (const [k, v] of Object.entries(headers)) args.push("-H", `${k}: ${v}`);
    // Prefer the installed vercel binary; fall back to npx when absent.
    let bin = "npx";
    if (existsSync("/Users/sipi/.local/bin/vercel")) bin = "/Users/sipi/.local/bin/vercel";
    else {
      try { spawnSync("vercel", ["--version"], { stdio: "ignore" }); bin = "vercel"; } catch { /* keep npx */ }
    }
    const p = spawn(bin, bin === "npx" ? args : args.slice(1), { cwd: CWD });
    let out = "", err = "";
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("timeout")); }, timeoutMs);
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", () => {
      clearTimeout(t);
      const i = out.lastIndexOf("\nHTTP ");
      const body = i >= 0 ? out.slice(0, i) : out;
      const code = i >= 0 ? Number(out.slice(i).trim().replace("HTTP ", "")) : 0;
      let json = null; try { json = JSON.parse(body); } catch { /* */ }
      resolve({ code, json, body: body.slice(0, 2000), err: err.slice(-200) });
    });
  });
}

export function toolList() {
  return [
    {
      name: "source_search_preview",
      title: "Sipiteno Source Search (free preview, never settles)",
      description: "Runs the search on the protected preview and returns would_charge, useful_count and top titles. Always charged=false. No payment header is sent.",
      inputSchema: { type: "object", properties: { q: { type: "string" }, sources: { type: "string" }, limit: { type: "string" }, min_useful: { type: "string" }, lang: { type: "string" }, year_from: { type: "string" } }, required: ["q"], additionalProperties: false },
    },
    {
      name: "source_search",
      title: "Sipiteno Source Search (unpaid 402 from preview, or preview-mode results)",
      description: "Default: GET the paid preview route WITHOUT a payment header and return the x402 402 challenge (payTo unchanged). Pass preview:true to use the free preview path instead. Never signs or pays.",
      inputSchema: { type: "object", properties: { q: { type: "string" }, preview: { type: "boolean", description: "If true, call the free preview path and return real results (charged=false)" }, sources: { type: "string" }, limit: { type: "string" }, min_useful: { type: "string" }, lang: { type: "string" }, year_from: { type: "string" } }, required: ["q"], additionalProperties: false },
    },
  ];
}

function qs(args) {
  const u = new URLSearchParams();
  for (const k of ["q", "sources", "limit", "min_useful", "lang", "year_from"]) {
    if (args[k] != null && args[k] !== "") u.set(k, String(args[k]));
  }
  return u.toString();
}

function textResult(obj, isError) {
  const r = { content: [{ type: "text", text: JSON.stringify(obj) }] };
  if (obj && typeof obj === "object") r.structuredContent = obj;
  if (isError) r.isError = true;
  return r;
}

export async function callTool(name, args = {}) {
  args = args && typeof args === "object" ? args : {};
  if (name === "source_search_preview" || (name === "source_search" && args.preview === true)) {
    const r = await vercelCurl(`${PREVIEW}/api/x402/source-search-preview?${qs(args)}`);
    const body = r.json || { error: "non_json", http_status: r.code, body: r.body };
    body.wrapper = { preview: PREVIEW, http_status: r.code, charged: false, paid_call: false };
    return textResult(body, r.code !== 200);
  }
  if (name === "source_search") {
    // Unpaid call only — no PAYMENT-SIGNATURE.
    const r = await vercelCurl(`${PREVIEW}/api/x402/source-search?${qs(args)}`);
    const body = r.json || { error: "non_json", http_status: r.code, body: r.body };
    body.wrapper = { preview: PREVIEW, http_status: r.code, paid_call: false };
    return textResult(body, r.code !== 200);
  }
  return textResult({ error: "unknown_tool", name }, true);
}

export async function handleRpc(msg) {
  if (!msg || msg.jsonrpc !== "2.0") return { jsonrpc: "2.0", id: msg && msg.id, error: { code: -32600, message: "Invalid Request" } };
  if (!("id" in msg)) return null;
  if (msg.method === "tools/list") return { jsonrpc: "2.0", id: msg.id, result: { tools: toolList() } };
  if (msg.method === "tools/call") {
    const name = msg.params && msg.params.name;
    const args = (msg.params && msg.params.arguments) || {};
    try { return { jsonrpc: "2.0", id: msg.id, result: await callTool(name, args) }; }
    catch (e) { return { jsonrpc: "2.0", id: msg.id, result: textResult({ error: String(e.message || e).slice(0, 200), charged: false }, true) }; }
  }
  return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "Method not found" } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const name = process.argv[2] || "source_search_preview";
  const args = process.argv[3] ? JSON.parse(process.argv[3]) : { q: "solid state battery electrolyte", limit: "5", min_useful: "1" };
  const out = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  console.log(JSON.stringify(out, null, 2));
}
