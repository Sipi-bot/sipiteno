import { clientIpForVerifyLimit } from "./_lib/verify-fail-limit.mjs";
// Sipiteno remote MCP server (streamable HTTP, stateless JSON responses) at https://sipiteno.com/mcp
// Every paid tool is the SAME x402 v2 resource as its HTTP route under /api/x402/*: same price, same payTo
// (SIPI_X402_PAY_TO_WALLET), same verify -> run -> settle-only-on-a-real-answer flow. The MCP layer calls the
// existing HTTP handler in-process, so payment logic is not duplicated.
// x402 over MCP follows the x402 v2 MCP transport spec (coinbase/x402 specs/transports-v2/mcp.md):
//   no payment  -> tool result { isError: true, structuredContent: PaymentRequired, content[0].text: JSON }
//   payment     -> params._meta["x402/payment"] = PaymentPayload
//   settled     -> result._meta["x402/payment-response"] = SettlementResponse
import toolHandler, { TOOLS as HTTP_TOOLS } from "./x402/[tool].mjs";
import storeCheckHandler from "./x402-store-check.mjs";
import {
  getSkillResult,
  listSkillsResult,
  readSkillResource,
  skillResource,
  skillsCapability,
} from "./_lib/mcp-skills.mjs";

export const SERVER_INFO = { name: "com.sipiteno/agent-prechecks", title: "Sipiteno agent pre-checks (x402)", version: "1.0.0", websiteUrl: "https://sipiteno.com" };
export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const PAYMENT_META_KEY = "x402/payment";
export const PAYMENT_RESPONSE_META_KEY = "x402/payment-response";
export const SIWX_META_KEY = "x402/sign-in-with-x";

const STORE_CHECK = {
  slug: "x402-store-check",
  path: "/api/x402-store-check",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno Store Check",
  tags: ["shopify", "woocommerce", "ai-agents", "ecommerce", "store-check", "x402"],
  category: "ecommerce",
  description: "Read-only audit of public store pages for AI shopping readiness (WooCommerce, Shopify, others). Asks a Shopify store's /api/mcp two policy questions (holiday delivery cutoff, return window) and reads homepage, one product page, /.well-known/ucp, /llms.txt, sitemap and robots.txt for a checklist mirroring public WooCommerce 11.4 items, with prioritized fixes. $0.05 per call. Not charged when the store is unreachable or serves an empty, challenge, parked or maintenance page.",
  params: { domain: { description: "Store domain to check (WooCommerce, Shopify or other), e.g. mudwtr.com" } },
  required: ["domain"],
};

// MCP tool name -> backing HTTP tool. Base order follows /openapi.json; slugs
// added to the registry later are appended automatically so the MCP surface
// never falls behind the HTTP catalog.
const STATIC_ORDER = ["preflight", "trust-check", "package-guard", "token-safety", "domain-trust", "email-check", "vat-check", "fx-rate", "page-read", "store-policy", "injection-screen", "store-check", "sanctions-screen", "tx-guard", "iban-check", "sign-or-stop", "source-search", "csv-preflight", "company-enrich", "web-search", "weather", "rtl-fix", "uk-officers-psc", "email-send", "grants-search", "crypto-price", "weather-forecast", "funding-rates", "polymarket-odds", "stock-quote", "gas-fees", "trending-coins", "crypto-news", "swap-quote", "ens-lookup", "defi-yields", "wallet-balance", "base-tx", "erc20-allowance", "stablecoin-peg", "payment-qr", "sig-verify", "bridge-quote", "wallet-multicall", "crypto-history", "invoice-usdc", "portfolio-value", "payment-proof", "gas-cost-estimate", "x402-price-bench", "x402-price-forge", "x402-bill-audit", "x402-seller-score", "x402-seller-health", "x402-tool-finder", "x402-niche-scanner", "x402-buy-advisor", "x402-seller-compare", "x402-catalog-stats", "x402-spend-forecast", "x402-latency-probe", "x402-bulk-quote", "x402-manifest-forge", "x402-facilitator-check", "x402-sla-probe", "x402-manifest-diff", "x402-compat-check", "x402-tx-audit", "x402-price-check", "x402-spend-scan", "x402-revenue-scan", "x402-price-rank", "x402-market-pulse", "x402-settle-verify", "x402-seller-dashboard", "x402-bulk-probe", "x402-token-snapshot", "x402-token-compare", "x402-token-range", "x402-token-volatility", "x402-niche-audit", "x402-listing-quality", "x402-color-contrast", "x402-utm-builder", "x402-pay-decode", "x402-md-table", "x402-html-escape", "x402-duration-format", "x402-mac-info", "x402-jwt-decode", "x402-filename-clean", "x402-percent", "x402-geo-distance", "x402-grammar-count", "x402-date-math", "x402-card-validate", "x402-toml-json", "x402-list-format", "x402-text-wrap", "x402-text-stats", "x402-rot-shift", "x402-text-extract", "x402-byte-size", "x402-url-parse", "x402-sentences", "x402-word-frequency", "x402-text-case", "x402-csv-transpose", "x402-strip-html", "x402-time-ago", "x402-num-abbreviate", "x402-sort-lines", "x402-line-numbers", "x402-url-encode", "x402-ini-json", "x402-plist-json", "x402-env-parse", "x402-timestamp-convert", "x402-soundex", "x402-reading-time", "x402-extract-emails", "x402-color-convert", "x402-password-strength", "x402-extract-phones", "x402-extract-domains", "x402-parse-name", "x402-strip-accents", "x402-normalize-whitespace", "x402-alphabet-index", "x402-extract-ips", "x402-country-codes", "x402-extract-nums", "x402-strip-markdown", "x402-url-resolve", "x402-extract-times", "x402-extract-money", "x402-iso-week", "x402-extract-macs", "x402-fiscal-quarter", "x402-extract-cashtags", "x402-extract-hex-colors", "x402-extract-rgb-colors", "x402-extract-timezones", "x402-extract-ports", "x402-extract-measurements", "x402-extract-md-links", "x402-extract-handles", "x402-extract-emojis", "x402-extract-code-blocks", "x402-extract-uuids", "x402-extract-roman-numerals", "x402-number-words", "x402-extract-quotes", "x402-extract-file-paths", "x402-extract-temperatures", "x402-extract-versions", "x402-extract-palindromes", "x402-extract-hashtags", "x402-extract-acronyms", "x402-extract-coordinates", "x402-extract-distances", "x402-extract-volumes", "x402-extract-speeds", "x402-extract-fractions", "x402-extract-elevations", "x402-extract-bearings", "x402-extract-dimensions", "x402-extract-ages", "x402-extract-angles", "x402-extract-geohashes", "x402-extract-isbns", "x402-extract-ratios", "x402-cron-next-run", "x402-url-normalize", "x402-rot-cipher", "x402-byte-size"];
const ORDER = [
  ...STATIC_ORDER.filter((s, i, a) => a.indexOf(s) === i && (s === "store-check" || HTTP_TOOLS[s])),
  ...Object.keys(HTTP_TOOLS).filter((s) => !STATIC_ORDER.includes(s)),
];
export const PAID = ORDER.map((slug) => {
  const t = slug === "store-check" ? STORE_CHECK : HTTP_TOOLS[slug];
  if (!t) throw new Error("missing tool " + slug);
  return { name: slug.replace(/-/g, "_"), slug, tool: t, method: t.method === "POST" ? "POST" : "GET" };
});
const BY_NAME = Object.fromEntries(PAID.map((p) => [p.name, p]));

// Claude-directory lite surface: the reviewer caps listing text + tools/list at
// 250 KB total, so /mcp-lite serves only the flagship subset (~40 tools). The
// full catalog stays on /mcp; list_tools_pricing (free) still lists everything.
export const LITE = new Set([
  "sign_or_stop", "preflight", "trust_check", "domain_trust", "injection_screen",
  "token_safety", "tx_guard", "sanctions_screen", "iban_check", "vat_check",
  "email_check", "store_policy", "store_check", "page_read", "web_search",
  "source_search", "fx_rate", "csv_preflight", "uk_officers_psc", "company_enrich",
  "base_tx", "payment_proof", "wallet_balance", "ens_lookup", "stablecoin_peg",
  "gas_fees", "crypto_price", "x402_tool_finder", "x402_price_bench",
  "x402_seller_score", "x402_catalog_stats", "x402_settle_verify",
  "x402_listing_quality", "x402_manifest_forge", "x402_facilitator_check",
  "x402_trust_check", "x402_preflight",
].filter((n) => !!BY_NAME[n]));

function inputSchemaFor(t) {
  const properties = {};
  for (const [k, p] of Object.entries(t.params || {})) {
    const s = { type: p.type || "string" };
    if (p.description) s.description = p.description;
    if (p.enum) s.enum = p.enum;
    if (p.example !== undefined) s.examples = [p.example];
    if (p.pattern) s.pattern = p.pattern;
    properties[k] = s;
  }
  const schema = { type: "object", properties, required: t.required || [], additionalProperties: false };
  if (t.inputRequiredAnyOf) {
    schema.required = schema.required.filter((name) => !t.inputRequiredAnyOf.includes(name));
    schema.anyOf = t.inputRequiredAnyOf.map((name) => ({ required: [name] }));
  }
  return schema;
}

export function usd(atomic) { return "$" + (Number(atomic) / 1e6).toFixed(3).replace(/0$/, ""); }

export function toolList(lite = false) {
  const free = {
    name: "list_tools_pricing",
    title: "List tools and prices (free)",
    description: "Free. Lists every paid Sipiteno tool with its price in USDC on Base, the x402 payment details (scheme, network, asset, payTo) and the equivalent HTTP route. Call this first to see what each check costs.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "List tools and prices (free)", readOnlyHint: true, openWorldHint: false },
  };
  const paid = PAID.filter((p) => !lite || LITE.has(p.name)).map((p) => ({
    name: p.name,
    title: p.tool.serviceName,
    description: `${p.tool.description} Paid tool: ${usd(p.tool.priceAtomic)} USDC on Base via x402. Without payment it returns the x402 PaymentRequired (isError) - pay and retry with _meta["x402/payment"].`,
    inputSchema: inputSchemaFor(p.tool),
    ...(p.tool.outputSchema ? { outputSchema: p.tool.outputSchema } : {}),
    // email_send delivers an email, so it is not read-only. Every other paid tool only reads or computes.
    annotations: { title: p.tool.serviceName, readOnlyHint: p.name !== "email_send", openWorldHint: true, idempotentHint: true },
    _meta: { "x402/price": { amount: String(p.tool.priceAtomic), asset: "USDC", network: "eip155:8453", usd: usd(p.tool.priceAtomic) }, "x402/http": `${p.method} https://sipiteno.com${p.tool.path}` },
  }));
  return [free, ...paid];
}

function pricing(env) {
  const payTo = String(env.SIPI_X402_PAY_TO_WALLET || "").trim() || null;
  return {
    currency: "USDC",
    network: "eip155:8453 (Base mainnet)",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    scheme: "exact",
    payTo,
    rails: [
      { id: "base", network: "eip155:8453", asset: "USDC", contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6, scheme: "exact" },
      { id: "bsc", network: "eip155:56", asset: "USDC", contract: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18, scheme: "exact", extra: { assetTransferMethod: "permit2" } },
      { id: "mpp", network: "tempo:4217", scheme: "Payment", method: "tempo" },
    ],
    how_to_pay: "Call a paid tool without payment to get the x402 PaymentRequired (isError result, structuredContent). Sign the exact-scheme USDC authorization with an x402 client (e.g. @x402/mcp, AgentCash) and retry the same call with params._meta[\"x402/payment\"]. BSC Permit2 and MPP Tempo are also accepted. You are charged only when the tool returns a real answer.",
    tools: PAID.map((p) => ({
      tool: p.name,
      price_usd: usd(p.tool.priceAtomic),
      amount_atomic: String(p.tool.priceAtomic),
      amount_atomic_bsc: String(BigInt(p.tool.priceAtomic) * 1000000000000n),
      http: `${p.method} https://sipiteno.com${p.tool.path}`,
      summary: p.tool.serviceName,
    })),
    docs: ["https://sipiteno.com/openapi.json", "https://sipiteno.com/.well-known/x402"],
    contact: "sales@sipiteno.com",
    generated_at: new Date().toISOString(),
  };
}

function fakeRes() {
  return {
    code: 200, headers: {}, body: undefined,
    status(c) { this.code = c; return this; },
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
    json(b) { this.body = b; return this; },
    end(b) { if (b !== undefined && this.body === undefined) this.body = b; return this; },
  };
}

function textResult(obj, isError) {
  const r = { content: [{ type: "text", text: JSON.stringify(obj) }] };
  if (obj && typeof obj === "object" && !Array.isArray(obj)) r.structuredContent = obj;
  if (isError) r.isError = true;
  return r;
}

function encodePayment(p) {
  if (p == null) return "";
  if (typeof p === "string") return p.trim();
  return Buffer.from(JSON.stringify(p)).toString("base64");
}

export async function callPaidTool(name, args, meta, deps = {}) {
  const p = BY_NAME[name];
  if (!p) return null;
  args = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  const payment = meta && typeof meta === "object" ? meta[PAYMENT_META_KEY] : undefined;
  const headers = {};
  if (deps.authorization) headers.authorization = deps.authorization;
  const enc = encodePayment(payment);
  if (enc) headers["payment-signature"] = enc;
  const siwx = meta && typeof meta === "object" ? meta[SIWX_META_KEY] || meta["sign-in-with-x"] : undefined;
  if (!enc && siwx && p.tool.freeTier) headers["sign-in-with-x"] = encodePayment(siwx);
  const req = p.method === "POST"
    ? { method: "POST", headers: { ...headers, "content-type": "application/json" }, query: { tool: p.slug }, body: args }
    : { method: "GET", headers, query: p.slug === "store-check" ? { ...stringify(args) } : { ...stringify(args), tool: p.slug } };
  if (deps.verifyClientIp) req.verifyClientIp = deps.verifyClientIp;
  const res = fakeRes();
  if (deps.mppClientIp) req.mppClientIp = deps.mppClientIp;
  if (p.slug === "store-check") await storeCheckHandler(req, res, deps);
  else await toolHandler(req, res, deps);
  const body = res.body;
  if (res.code === 402) return textResult(body, true);
  if (res.code === 200) {
    const out = textResult(body, false);
    const rcpt = res.headers["payment-response"];
    if (rcpt) {
      try { out._meta = { [PAYMENT_RESPONSE_META_KEY]: JSON.parse(Buffer.from(String(rcpt), "base64").toString("utf-8")) }; } catch { /* ignore */ }
    }
    return out;
  }
  // Preserve "unknown" when settlement started but its outcome is uncertain.
  const charged = body && typeof body === "object" && body.charged === "unknown" ? "unknown" : false;
  return textResult({ ...(body && typeof body === "object" ? body : { error: String(body || "error") }), http_status: res.code, charged }, true);
}

function stringify(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === "tool") continue;
    if (v == null) continue;
    out[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  return out;
}

// MCP batches: cap the number of items and stop starting new items once too
// little of the 30 s function budget remains for verify + run + settle + receipt.
export const MCP_BATCH_MAX_ITEMS = 10;
export const MCP_BATCH_STOP_STARTING_MS = 12000;
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function handleRpc(msg, deps = {}, lite = false) {
  const env = deps.env || process.env;
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg && msg.id, -32600, "Invalid Request");
  }
  const isNotification = !("id" in msg);
  const { id, method } = msg;
  const params = msg.params || {};
  if (isNotification) return null;
  switch (method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return { jsonrpc: "2.0", id, result: {
        protocolVersion,
        capabilities: skillsCapability(),
        serverInfo: SERVER_INFO,
        instructions: "source_search is a citable search over Wikipedia, Crossref and OpenAlex: $0.005, charged only when enough results contain the query terms (min_useful); otherwise 404 and no charge. 20 free useful searches per wallet per UTC day via _meta[\"x402/sign-in-with-x\"] (shared with sign_or_stop). Start with sign_or_stop before signing any Base transaction or EIP-712 payload: allow/warn/block with reasons, $0.01, never charged without a verdict, 20 free per wallet per day via _meta[\"x402/sign-in-with-x\"]. Pay-per-call pre-checks an AI agent runs before it acts: x402 endpoint preflight and trust check, npm/PyPI package guard, Base token safety, transaction/signature guard, OFAC name screen, IBAN check, domain and email checks, EU VAT, ECB FX, page read, prompt-injection screen, Shopify store policy. Call list_tools_pricing (free) first. Paid tools use x402 (USDC on Base): an unpaid call returns PaymentRequired; retry with _meta[\"x402/payment\"]. Signals, not guarantees. If a response has charged: \"unknown\", the payment may or may not have been taken: do not retry the payment or sign a new one; check the settlement later using the returned transaction.",
      } };
    }
    case "ping": return { jsonrpc: "2.0", id, result: {} };
    case "tools/list": return { jsonrpc: "2.0", id, result: { tools: toolList(lite) } };
    case "tools/call": {
      const name = params.name;
      if (lite && name !== "list_tools_pricing" && !LITE.has(name)) {
        return rpcError(id, -32602, `Tool ${name} is not on the lite surface. Use https://sipiteno.com/mcp for the full catalog of ${PAID.length} tools, or call list_tools_pricing (free) to see everything with prices.`);
      }
      if (name === "list_tools_pricing") return { jsonrpc: "2.0", id, result: textResult(pricing(env), false) };
      if (!BY_NAME[name]) return rpcError(id, -32602, `Unknown tool: ${name}`);
      try {
        return { jsonrpc: "2.0", id, result: await callPaidTool(name, params.arguments, params._meta, deps) };
      } catch (e) {
        return { jsonrpc: "2.0", id, result: textResult({ error: "tool_failed", charged: false, details: String((e && e.message) || e).slice(0, 200) }, true) };
      }
    }
    case "resources/list": return { jsonrpc: "2.0", id, result: { resources: [skillResource()] } };
    case "resources/read": {
      const uri = typeof params.uri === "string" ? params.uri : "";
      const read = readSkillResource(uri);
      if (!read) return rpcError(id, -32602, `Unknown resource: ${uri}`);
      return { jsonrpc: "2.0", id, result: read };
    }
    case "skills/list": return { jsonrpc: "2.0", id, result: listSkillsResult() };
    case "skills/get": {
      const requested = params.uri || (params.name ? `skill://${params.name}/SKILL.md` : "");
      const skill = getSkillResult(requested) || (params.name === "sipiteno-prechecks" ? getSkillResult("skill://sipiteno-prechecks/SKILL.md") : null);
      if (!skill) return rpcError(id, -32602, `Unknown skill: ${params.name || params.uri || ""}`);
      return { jsonrpc: "2.0", id, result: skill };
    }
    case "prompts/list": return { jsonrpc: "2.0", id, result: { prompts: [] } };
    default: return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export default async function handler(req, res, deps = {}) {
  deps = { ...deps, verifyClientIp: clientIpForVerifyLimit(req) };
  const requestStartedAt = deps.requestStartedAt ?? Date.now();
  const { clientIpOf } = await import("./_lib/mpp-guard.mjs");
  deps = { ...deps, mppClientIp: clientIpOf(req) };
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method === "GET") {
    // Browser and directory clicks used to get a raw 405. POST JSON-RPC is unchanged.
    res.setHeader("Allow", "GET, POST, OPTIONS");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(200).json({
      ok: true,
      server: SERVER_INFO,
      transport: "mcp-streamable-http",
      endpoint: "https://sipiteno.com/mcp",
      method: "POST",
      content_type: "application/json",
      protocol_versions: SUPPORTED_VERSIONS,
      how_to_connect: "POST JSON-RPC to https://sipiteno.com/mcp with Content-Type: application/json. Start with initialize, then tools/list. Paid tools return an x402 PaymentRequired until the client retries with payment.",
      docs: ["https://sipiteno.com/SKILL.md", "https://sipiteno.com/.well-known/mcp/server-card.json", "https://sipiteno.com/openapi.json"],
      contact: "sales@sipiteno.com",
    });
  }
  if (req.method !== "POST") {
    // Stateless server: no server-initiated SSE stream and no sessions to delete.
    res.setHeader("Allow", "GET, POST, OPTIONS");
    res.setHeader("Content-Type", "application/json");
    return res.status(405).json(rpcError(null, -32000, "Method not allowed. POST JSON-RPC to https://sipiteno.com/mcp (MCP streamable HTTP)."));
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
  const rpcDeps = { ...deps, requestStartedAt, authorization: (req.headers && (req.headers.authorization || req.headers.Authorization)) || deps.authorization };
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (batch && i >= MCP_BATCH_MAX_ITEMS) { if (m && m.id !== undefined) out.push(rpcError(m.id, -32000, "Batch item skipped: batch is limited to " + MCP_BATCH_MAX_ITEMS + " items; no payment was taken for this item")); continue; }
    // Leave enough time for this item to verify, run, settle and prove the
    // receipt, so items that already settled are always returned.
    if (batch && i > 0 && Date.now() - requestStartedAt > MCP_BATCH_STOP_STARTING_MS) {
      if (m && m.id !== undefined) out.push(rpcError(m.id, -32000, "Batch item skipped: too little time remained in this request; no payment was taken for this item"));
      continue;
    }
    const r = await handleRpc(m, rpcDeps); if (r) out.push(r);
  }
  if (!out.length) return res.status(202).end();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(200).json(batch ? out : out[0]);
}
