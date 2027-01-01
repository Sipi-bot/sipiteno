// Discovery-only MCP server for AI directories (Claude connectors, ChatGPT plugins).
// https://sipiteno.com/mcp/directory  (rewrite -> /api/mcp-directory)
// Free, read-only, stateless streamable HTTP (JSON responses). It never pays, never signs,
// never sends a payment header. Paid calls happen directly against a tool's HTTP route or
// https://sipiteno.com/mcp, outside this server. The existing /mcp, /mcp-lite and slices are untouched.
import { assertPublicHttpUrl } from "./_lib/ssrf-guard.mjs";
import {
  loadCatalog, slugOf, findResource, findResourceByUrl, decimalsFor, atomicToDecimal,
  assetLabel, networksOf, summaryOf, NETWORK_NAMES,
} from "./_lib/mcp-directory-catalog.mjs";

export const SERVER_INFO = {
  name: "com.sipiteno/agent-directory",
  title: "Sipiteno x402 tool directory",
  version: "1.0.0",
  websiteUrl: "https://sipiteno.com",
};
export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const INSTRUCTIONS = "Discovery only. This server lists and describes the Sipiteno x402 tool catalog and reads live prices. It is free, never pays, never signs and never sends a payment. Paid calls are made directly against a tool's HTTP route or https://sipiteno.com/mcp, outside this server. Use search_tools or list_categories to browse, get_tool for one tool's inputs and price, and get_quote to read the live unpaid HTTP 402 challenge of a Sipiteno route.";

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
const obj = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

const TOOL_SUMMARY_PROPS = {
  name: { type: "string" }, title: { type: "string" }, summary: { type: "string" }, category: { type: ["string", "null"] },
  price_usd: { type: ["string", "null"], description: "Price in USD as a decimal string" }, asset: { type: "string" },
  networks: { type: "array", items: { type: "string" }, description: "CAIP-2 network ids" },
  http_route: { type: "string" }, preview_url: { type: ["string", "null"] }, last_checked: { type: ["string", "null"] },
};

export const TOOLS = [
  {
    name: "search_tools",
    title: "Search Sipiteno tools",
    description: "Searches the Sipiteno x402 tool catalog by keyword, category, network and maximum price. Returns up to 25 matching tools with name, title, summary, price, networks, HTTP route and free preview URL.",
    inputSchema: obj({
      query: { type: "string", maxLength: 200, description: "Keywords matched against tool name, title, description and tags" },
      category: { type: "string", maxLength: 64, description: "Category id from list_categories" },
      network: { type: "string", maxLength: 64, description: "CAIP-2 network id (eip155:8453, eip155:56, eip155:42220) or name (base, bsc, celo)" },
      max_price_usd: { type: ["number", "string"], description: "Maximum price in USD, e.g. 0.01" },
      limit: { type: "integer", minimum: 1, maximum: 25, default: 10, description: "Maximum results, 1-25 (default 10)" },
    }),
    outputSchema: obj({
      query: { type: ["object", "null"] }, total_matches: { type: "integer" }, returned: { type: "integer" },
      catalog_tool_count: { type: "integer" }, results: { type: "array", items: obj(TOOL_SUMMARY_PROPS) },
    }, ["total_matches", "returned", "results"]),
    annotations: { title: "Search Sipiteno tools", ...RO, openWorldHint: false },
  },
  {
    name: "get_tool",
    title: "Get one Sipiteno tool",
    description: "Returns one Sipiteno x402 tool by name: inputs, price, payment options per network, payTo address, HTTP route and free preview URL.",
    inputSchema: obj({ name: { type: "string", minLength: 1, maxLength: 128, description: "Tool name from search_tools, e.g. domain-trust" } }, ["name"]),
    outputSchema: obj({
      ...TOOL_SUMMARY_PROPS, description: { type: "string" }, method: { type: "string" },
      inputs: { type: "array", items: { type: "object" } }, pay_to: { type: ["string", "null"] },
      payment_options: { type: "array", items: { type: "object" } }, tags: { type: "array", items: { type: "string" } },
    }, ["name", "price_usd", "networks"]),
    annotations: { title: "Get one Sipiteno tool", ...RO, openWorldHint: false },
  },
  {
    name: "get_quote",
    title: "Read live price quote",
    description: "Sends one unpaid request to a Sipiteno route, by tool name or sipiteno.com URL, and returns the live HTTP 402 payment challenge: status, x402 version, and each accepted option with price, asset, network, payTo and scheme. Only sipiteno.com hosts are allowed. Never pays.",
    inputSchema: obj({
      name: { type: "string", minLength: 1, maxLength: 128, description: "Tool name from search_tools, e.g. domain-trust" },
      url: { type: "string", minLength: 1, maxLength: 2048, description: "HTTPS URL of a Sipiteno route, e.g. https://sipiteno.com/api/x402/domain-trust" },
    }),
    outputSchema: obj({
      tool: { type: ["string", "null"] }, url: { type: "string" }, method: { type: "string" }, status: { type: "integer" },
      x402_version: { type: ["integer", "null"] },
      accepts: { type: "array", items: obj({
        scheme: { type: ["string", "null"] }, network: { type: ["string", "null"] }, network_name: { type: ["string", "null"] }, asset: { type: ["string", "null"] },
        asset_symbol: { type: ["string", "null"] }, amount_atomic: { type: ["string", "null"] }, price: { type: ["string", "null"] },
        pay_to: { type: ["string", "null"] }, max_timeout_seconds: { type: ["integer", "null"] },
      }) },
      challenge_source: { type: "string" }, payment_required_header: { type: ["string", "null"] }, checked_at: { type: "string" }, paid: { type: "boolean" },
    }, ["url", "status", "accepts"]),
    annotations: { title: "Read live price quote", ...RO, openWorldHint: true },
  },
  {
    name: "list_categories",
    title: "List tool categories",
    description: "Lists the categories in the Sipiteno x402 tool catalog with the number of tools in each.",
    inputSchema: obj({}),
    outputSchema: obj({
      category_count: { type: "integer" }, catalog_tool_count: { type: "integer" },
      categories: { type: "array", items: obj({ category: { type: "string" }, tool_count: { type: "integer" } }) },
    }, ["categories"]),
    annotations: { title: "List tool categories", ...RO, openWorldHint: false },
  },
  {
    name: "catalog_stats",
    title: "Catalog statistics",
    description: "Returns live Sipiteno x402 catalog statistics: tool count, price range in USD, networks and payment rails, and when the catalog was generated.",
    inputSchema: obj({}),
    outputSchema: obj({
      tool_count: { type: "integer" }, price_usd_min: { type: ["string", "null"] }, price_usd_max: { type: ["string", "null"] },
      networks: { type: "array", items: { type: "object" } }, category_count: { type: "integer" }, generated_at: { type: ["string", "null"] },
    }, ["tool_count"]),
    annotations: { title: "Catalog statistics", ...RO, openWorldHint: false },
  },
];
const TOOL_NAMES = TOOLS.map((t) => t.name);
const BY_TOOL = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

const rpcError = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });

function ok(data) {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError: false };
}
function fail(message, extra = {}) {
  const data = { error: message, ...extra };
  return { content: [{ type: "text", text: message }], structuredContent: data, isError: true };
}

class ArgError extends Error {}
const bad = (msg) => { throw new ArgError(msg); };

function checkArgs(tool, args) {
  if (args == null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) bad("arguments must be an object.");
  const schema = tool.inputSchema;
  for (const k of Object.keys(args)) {
    if (!(k in schema.properties)) bad(`Unknown field "${k}". Allowed fields: ${Object.keys(schema.properties).join(", ") || "none"}.`);
  }
  for (const k of schema.required || []) {
    if (args[k] === undefined) bad(`Missing required field "${k}".`);
  }
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue;
    const p = schema.properties[k];
    const types = Array.isArray(p.type) ? p.type : [p.type];
    const actual = Array.isArray(v) ? "array" : v === null ? "null" : Number.isInteger(v) ? "integer" : typeof v;
    const typeOk = types.includes(actual) || (actual === "integer" && types.includes("number"));
    if (!typeOk) bad(`Field "${k}" must be ${types.join(" or ")}, got ${actual}.`);
    if (typeof v === "string") {
      if (p.minLength && v.trim().length < p.minLength) bad(`Field "${k}" must not be empty.`);
      if (p.maxLength && v.length > p.maxLength) bad(`Field "${k}" must be at most ${p.maxLength} characters.`);
    }
    if (p.type === "integer" && (v < (p.minimum ?? -Infinity) || v > (p.maximum ?? Infinity))) bad(`Field "${k}" must be an integer from ${p.minimum} to ${p.maximum}.`);
  }
  return args;
}

function parsePrice(v) {
  if (v === undefined) return undefined;
  const s = String(v).trim().replace(/^\$/, "");
  if (!/^\d+(\.\d+)?$/.test(s)) bad('Field "max_price_usd" must be a non-negative decimal number, e.g. 0.01.');
  return Number(s);
}

function normNetwork(v) {
  const s = String(v).trim().toLowerCase();
  if (s === "base") return "eip155:8453";
  if (s === "bsc" || s === "bnb") return "eip155:56";
  if (s === "celo") return "eip155:42220";
  if (s === "tempo") return "tempo:4217";
  return s;
}

async function inputsFor(r, deps) {
  const slug = slugOf(r);
  let t = null;
  try {
    const mod = deps.httpTools ? { TOOLS: deps.httpTools } : await import("./x402/[tool].mjs");
    t = mod.TOOLS && mod.TOOLS[slug];
  } catch { t = null; }
  if (!t && (slug === "store-check" || slug === "x402-store-check")) t = { params: { domain: { description: "Store domain to check (WooCommerce, Shopify or other), e.g. mudwtr.com" } }, required: ["domain"] };
  if (!t) return [];
  const req = new Set(t.required || []);
  return Object.entries(t.params || {}).map(([name, p]) => ({
    name, type: p.type || "string", required: req.has(name), description: p.description || null,
    ...((r.method || "GET") === "POST" ? { in: "body" } : { in: "query" }),
  }));
}

function paymentOptions(r) {
  return (r.accepts || []).map((a) => {
    const dec = decimalsFor(a.network, a.asset, a.extra);
    return {
      scheme: a.scheme || null, network: a.network || null, network_name: NETWORK_NAMES[a.network] || null,
      asset: a.asset || null, asset_symbol: assetLabel(a.network, a.asset), amount_atomic: a.amount != null ? String(a.amount) : null,
      price: atomicToDecimal(a.amount, dec), pay_to: a.payTo || null,
    };
  });
}

async function searchTools(args, deps) {
  const doc = await loadCatalog(deps);
  const limit = args.limit ?? 10;
  const maxPrice = parsePrice(args.max_price_usd);
  const net = args.network !== undefined ? normNetwork(args.network) : undefined;
  const cat = args.category !== undefined ? args.category.trim().toLowerCase() : undefined;
  if (cat !== undefined && !doc.resources.some((r) => String(r.category || "").toLowerCase() === cat)) {
    const cats = [...new Set(doc.resources.map((r) => r.category).filter(Boolean))].sort();
    return fail(`Unknown category "${args.category}". Use list_categories to see valid categories.`, { categories_sample: cats.slice(0, 40) });
  }
  const terms = String(args.query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];
  for (const r of doc.resources) {
    if (cat !== undefined && String(r.category || "").toLowerCase() !== cat) continue;
    if (net !== undefined && !networksOf(r).map((n) => n.toLowerCase()).includes(net)) continue;
    if (maxPrice !== undefined && !(Number(r.price_usdc) <= maxPrice)) continue;
    let score = 0;
    if (terms.length) {
      const name = slugOf(r).toLowerCase();
      const title = String(r.serviceName || "").toLowerCase();
      const desc = String(r.description || "").toLowerCase();
      const tags = (r.tags || []).join(" ").toLowerCase() + " " + String(r.category || "").toLowerCase();
      let all = true;
      for (const t of terms) {
        let s = 0;
        if (name.includes(t)) s += 5;
        if (title.includes(t)) s += 3;
        if (tags.includes(t)) s += 2;
        if (desc.includes(t)) s += 1;
        if (!s) { all = false; break; }
        score += s;
      }
      if (!all) continue;
    }
    scored.push({ r, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const results = scored.slice(0, limit).map(({ r }) => summaryOf(r, doc.generated_at));
  return ok({
    query: { query: args.query ?? null, category: args.category ?? null, network: args.network ?? null, max_price_usd: args.max_price_usd ?? null, limit },
    total_matches: scored.length, returned: results.length, catalog_tool_count: doc.resources.length, results,
  });
}

async function getTool(args, deps) {
  const doc = await loadCatalog(deps);
  const r = findResource(doc, args.name);
  if (!r) return fail(`No Sipiteno tool named ${String(args.name).slice(0, 128)}. Use search_tools.`);
  return ok({
    ...summaryOf(r, doc.generated_at),
    description: String(r.description || ""),
    method: r.method || "GET",
    inputs: await inputsFor(r, deps),
    pay_to: (r.accepts && r.accepts[0] && r.accepts[0].payTo) || doc.payTo || null,
    payment_options: paymentOptions(r),
    tags: Array.isArray(r.tags) ? r.tags : [],
  });
}

const ALLOWED_HOSTS = new Set(["sipiteno.com", "www.sipiteno.com"]);

export function checkQuoteUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return { error: `Field "url" is not a valid absolute URL. Expected an https://sipiteno.com/... URL.` }; }
  if (u.protocol !== "https:") return { error: "Only https:// sipiteno.com URLs are allowed." };
  if (u.username || u.password) return { error: "URLs with credentials are not allowed." };
  if (u.port && u.port !== "443") return { error: "URLs with a non-default port are not allowed." };
  const host = u.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return { error: `Host "${host.slice(0, 100)}" is not allowed. get_quote only reads Sipiteno routes on sipiteno.com.` };
  if (/^\/(checkout|api\/checkout|api\/billing)(\/|$)/i.test(u.pathname) || /buy\.stripe\.com/i.test(u.href)) return { error: "Checkout routes are not allowed." };
  u.hash = "";
  return { url: u };
}

function decodeChallenge(headerValue, bodyText) {
  const tryJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
  if (headerValue) {
    const raw = String(headerValue).trim();
    if (raw.length <= 65536) {
      let d = tryJson(raw);
      if (!d) { try { d = tryJson(Buffer.from(raw, "base64").toString("utf8")); } catch { d = null; } }
      if (d && typeof d === "object" && !Array.isArray(d)) return { challenge: d, source: "header" };
    }
    return { challenge: null, source: "header", headerInvalid: true };
  }
  const b = tryJson(String(bodyText || ""));
  if (b && typeof b === "object" && !Array.isArray(b)) return { challenge: b, source: "body" };
  return { challenge: null, source: "body" };
}

async function readLimited(res, max = 262144) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let n = 0;
  while (n < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); n += value.length;
  }
  try { await reader.cancel(); } catch {}
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, max).toString("utf8");
}

async function getQuote(args, deps) {
  if (args.name === undefined && args.url === undefined) return fail('Provide "name" (a tool name) or "url" (an https://sipiteno.com/... route).');
  if (args.name !== undefined && args.url !== undefined) return fail('Provide only one of "name" or "url".');
  const doc = await loadCatalog(deps);
  let r = null;
  let target;
  if (args.name !== undefined) {
    r = findResource(doc, args.name);
    if (!r) return fail(`No Sipiteno tool named ${String(args.name).slice(0, 128)}. Use search_tools.`);
    target = "https://sipiteno.com" + r.path;
  } else {
    const c = checkQuoteUrl(args.url);
    if (c.error) return fail(c.error);
    target = c.url.toString();
    r = findResourceByUrl(doc, target);
  }
  const method = r && r.method === "POST" ? "POST" : "GET";
  // SSRF guard: resolves the host and refuses private/reserved IPs.
  try {
    await assertPublicHttpUrl(target, deps.lookup);
  } catch (e) {
    return fail(`Refused to fetch ${target}: the host did not pass the public-address check (${String(e.message || e)}).`);
  }
  const f = deps.fetch || globalThis.fetch;
  let res;
  try {
    res = await f(target, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(deps.timeoutMs || 8000),
      headers: { accept: "application/json", "user-agent": "sipiteno-mcp-directory/1.0 (unpaid quote probe)", ...(method === "POST" ? { "content-type": "application/json" } : {}) },
      ...(method === "POST" ? { body: "{}" } : {}),
    });
  } catch (e) {
    const timeout = /timeout|abort/i.test(String((e && e.name) || "") + " " + String((e && e.message) || e));
    return fail(timeout ? `Timed out reading the unpaid 402 from ${target}. No price returned.` : `Could not reach ${target}: ${String((e && e.message) || e).slice(0, 160)}. No price returned.`, { url: target });
  }
  if (res.status >= 300 && res.status < 400) {
    try { await res.body?.cancel(); } catch {}
    return fail(`${target} answered HTTP ${res.status} (redirect). Redirects are not followed; no price returned.`, { url: target, status: res.status });
  }
  const header = res.headers.get("payment-required");
  const bodyText = await readLimited(res);
  if (res.status !== 402) {
    return fail(`${target} answered HTTP ${res.status}, not 402 Payment Required. No live quote available.`, { url: target, status: res.status });
  }
  const { challenge, source, headerInvalid } = decodeChallenge(header, bodyText);
  if (headerInvalid) return fail(`${target} returned HTTP 402 with a PAYMENT-REQUIRED header that is not a valid x402 challenge. No price returned.`, { url: target, status: 402 });
  if (!challenge || !Array.isArray(challenge.accepts) || !challenge.accepts.length) {
    return fail(`${target} returned HTTP 402 but no decodable x402 accepts[] challenge. No price returned.`, { url: target, status: 402 });
  }
  const accepts = challenge.accepts.slice(0, 10).map((a) => {
    const amount = a.amount ?? a.maxAmountRequired;
    const dec = decimalsFor(a.network, a.asset, a.extra);
    return {
      scheme: a.scheme ?? null, network: a.network ?? null, network_name: NETWORK_NAMES[a.network] || null,
      asset: a.asset ?? null, asset_symbol: a.asset ? assetLabel(a.network, a.asset) : null,
      amount_atomic: amount != null ? String(amount).slice(0, 80) : null,
      price: atomicToDecimal(amount, dec), pay_to: typeof a.payTo === "string" ? a.payTo : null,
      max_timeout_seconds: Number.isInteger(a.maxTimeoutSeconds) ? a.maxTimeoutSeconds : null,
    };
  });
  const version = challenge.x402Version ?? challenge.x402_version ?? null;
  return ok({
    tool: r ? slugOf(r) : null, url: target, method, status: 402,
    x402_version: Number.isInteger(version) ? version : null,
    challenge_source: source,
    accepts,
    payment_required_header: header ? String(header).slice(0, 16384) : null,
    checked_at: new Date().toISOString(),
    paid: false,
  });
}

async function listCategories(args, deps) {
  const doc = await loadCatalog(deps);
  const counts = new Map();
  for (const r of doc.resources) { const c = r.category || "uncategorized"; counts.set(c, (counts.get(c) || 0) + 1); }
  const categories = [...counts.entries()].map(([category, tool_count]) => ({ category, tool_count }))
    .sort((a, b) => b.tool_count - a.tool_count || a.category.localeCompare(b.category));
  return ok({ category_count: categories.length, catalog_tool_count: doc.resources.length, categories });
}

async function catalogStats(args, deps) {
  const doc = await loadCatalog(deps);
  const prices = doc.resources.map((r) => r.price_usdc).filter((p) => p != null && /^\d+(\.\d+)?$/.test(String(p))).map(String);
  const cmp = (a, b) => Number(a) - Number(b);
  const nets = new Map();
  for (const r of doc.resources) for (const a of r.accepts || []) {
    const k = a.network; if (!k) continue;
    if (!nets.has(k)) nets.set(k, { network: k, network_name: NETWORK_NAMES[k] || null, asset: assetLabel(k, a.asset), protocol: "x402", tool_count: 0 });
    nets.get(k).tool_count++;
  }
  const networks = [...nets.values()];
  if (doc.mpp) networks.push({ network: "tempo:4217", network_name: "Tempo", asset: "USDC", protocol: "MPP", tool_count: null });
  return ok({
    tool_count: doc.resources.length,
    price_usd_min: prices.length ? prices.slice().sort(cmp)[0] : null,
    price_usd_max: prices.length ? prices.slice().sort(cmp)[prices.length - 1] : null,
    networks,
    category_count: new Set(doc.resources.map((r) => r.category || "uncategorized")).size,
    generated_at: doc.generated_at || null,
  });
}

const IMPL = { search_tools: searchTools, get_tool: getTool, get_quote: getQuote, list_categories: listCategories, catalog_stats: catalogStats };

export async function handleRpc(msg, deps = {}) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg && !Array.isArray(msg) ? msg.id : null, -32600, "Invalid Request: expected a JSON-RPC 2.0 object with a method.");
  }
  const isNotification = !("id" in msg);
  const { id, method } = msg;
  if (isNotification) return null;
  const params = msg.params == null ? {} : msg.params;
  switch (method) {
    case "initialize": {
      const asked = params && params.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return { jsonrpc: "2.0", id, result: { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS } };
    }
    case "ping": return { jsonrpc: "2.0", id, result: {} };
    case "tools/list": return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    case "tools/call": {
      if (!params || typeof params !== "object" || Array.isArray(params)) return rpcError(id, -32602, "Invalid params: params must be an object with a tool name.");
      const name = params.name;
      if (typeof name !== "string" || !BY_TOOL[name]) {
        return rpcError(id, -32602, `Unknown tool: ${String(name).slice(0, 100)}. Valid tools: ${TOOL_NAMES.join(", ")}.`, { valid_tools: TOOL_NAMES });
      }
      let args;
      try { args = checkArgs(BY_TOOL[name], params.arguments); }
      catch (e) {
        if (e instanceof ArgError) return { jsonrpc: "2.0", id, result: fail(`Invalid arguments for ${name}: ${e.message}`) };
        throw e;
      }
      try {
        return { jsonrpc: "2.0", id, result: await IMPL[name](args, deps) };
      } catch (e) {
        if (e instanceof ArgError) return { jsonrpc: "2.0", id, result: fail(`Invalid arguments for ${name}: ${e.message}`) };
        return { jsonrpc: "2.0", id, result: fail(`${name} failed: ${String((e && e.message) || e).slice(0, 160)}. Try again later.`) };
      }
    }
    default: return rpcError(id, -32601, `Method not found: ${String(method).slice(0, 100)}. Supported methods: initialize, ping, tools/list, tools/call.`);
  }
}

function setCommonHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
}

export default async function handler(req, res, deps = {}) {
  try {
    setCommonHeaders(res);
    if (req.method === "OPTIONS") return res.status(204).end();
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST, OPTIONS");
      return res.status(405).json(rpcError(null, -32000, "Method not allowed. POST JSON-RPC to https://sipiteno.com/mcp/directory (MCP streamable HTTP, free discovery-only tool directory)."));
    }
    const ctype = String((req.headers && (req.headers["content-type"] || req.headers["Content-Type"])) || "").toLowerCase();
    if (ctype && !ctype.includes("application/json")) {
      res.setHeader("Content-Type", "application/json");
      return res.status(415).json(rpcError(null, -32000, "Unsupported Media Type. POST application/json."));
    }
    const proto = String((req.headers && (req.headers["mcp-protocol-version"] || req.headers["MCP-Protocol-Version"])) || "").trim();
    if (proto && !SUPPORTED_VERSIONS.includes(proto) && proto !== "2024-11-05") {
      res.setHeader("Content-Type", "application/json");
      return res.status(400).json(rpcError(null, -32000, `Unsupported MCP-Protocol-Version: ${proto.slice(0, 40)}. Supported: ${SUPPORTED_VERSIONS.join(", ")}.`));
    }
    const parseFail = () => {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(400).json(rpcError(null, -32700, "Parse error: request body is not valid JSON."));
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
      return res.status(400).json(rpcError(null, -32600, "Invalid Request: empty batch."));
    }
    const out = [];
    for (const m of msgs) { const r = await handleRpc(m, deps); if (r) out.push(r); }
    if (!out.length) return res.status(202).end();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(200).json(batch ? out : out[0]);
  } catch (e) {
    try {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(500).json(rpcError(null, -32603, "Internal error. Try again later."));
    } catch { return undefined; }
  }
}

