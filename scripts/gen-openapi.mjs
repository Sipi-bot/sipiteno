#!/usr/bin/env node
// Rebuild public/openapi.json into an agent-ready OpenAPI 3.1 document.
// Source of truth: PAID registry (path, method, params, price) plus existing
// curated summaries. Missing paid paths are added, stale paid paths removed,
// and x-payment-info is refreshed on every run.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PAID } from "../api/mcp-x402.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OA_PATH = path.join(ROOT, "public/openapi.json");
const TOOL_DIR = path.join(ROOT, "api/_lib/x402tools");

const ERROR_RESPONSE = {
  type: "object",
  required: ["error"],
  properties: {
    error: { type: "string", description: "Machine-readable error code" },
    hint: { type: "string", description: "How to fix the request" },
    note: { type: "string" },
    charged: {
      description: "false: no payment was taken. \"unknown\": settlement was attempted but its outcome is uncertain (facilitator fault or timeout after the payment authorization was verified); retry after 60 seconds and do not re-sign the same payload.",
      oneOf: [{ type: "boolean" }, { type: "string", enum: ["unknown"] }],
    },
  },
  additionalProperties: true,
};

const PARAM_DESCRIPTIONS = {
  payment_tx: "On-chain payment transaction hash for the delivery evidence record",
  response_sha256: "SHA-256 of the paid response body being attested",
  endpoint: "Paid endpoint URL the evidence refers to",
  endpoint_version: "Seller-declared endpoint or schema version",
  ttl_hours: "Hours the delivery-proof receipt stays valid",
  buyer_ref: "Buyer-side reference or order id for the dispute pack",
  price_usdc: "Gross price in USDC before splits and fees",
  payees: "Comma-separated payee addresses or JSON split list",
  protocol_fee_bps: "Protocol fee in basis points",
  gas_fee_usdc: "Estimated gas fee in USDC to subtract from the split",
  site_url: "Public site origin, e.g. https://example.com",
  name: "Site or service name",
  description: "Short site or service description",
  catalog_url: "Optional catalog URL advertised in discovery files",
  openapi_url: "Optional OpenAPI URL advertised in discovery files",
  contact_email: "Optional contact email advertised in discovery files",
  max_timeout_seconds: "Quoted payment timeout in seconds",
  quoted_amount_usd: "Quoted amount in USD",
  signings_per_day: "Expected payment signings per day",
  current_price_usd: "Current listed price in USD",
  calls_per_day: "Expected paid calls per day",
};

function schemaFromExample(example) {
  if (example === null || example === undefined) return { type: "object", additionalProperties: true };
  if (Array.isArray(example)) return { type: "array", items: example.length ? schemaFromExample(example[0]) : { type: "object", additionalProperties: true } };
  const t = typeof example;
  if (t === "string") return { type: "string" };
  if (t === "number") return { type: Number.isInteger(example) ? "integer" : "number" };
  if (t === "boolean") return { type: "boolean" };
  if (t === "object") {
    const properties = {};
    for (const [k, v] of Object.entries(example)) properties[k] = schemaFromExample(v);
    return { type: "object", properties, additionalProperties: true };
  }
  return { type: "object", additionalProperties: true };
}

function isBareObjectSchema(schema) {
  return !schema || (schema.type === "object" && !schema.properties && !schema.$ref && schema.additionalProperties === undefined);
}

function operationIdFor(method, apiPath) {
  const slug = String(apiPath || "")
    .replace(/^\/api\//, "")
    .replace(/^\//, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .toLowerCase();
  return `${String(method || "get").toLowerCase()}_${slug || "root"}`;
}

function paymentInfo(tool) {
  const amount = String(tool.priceAtomic);
  const usd = (Number(tool.priceAtomic) / 1e6).toString();
  return {
    offers: [{ intent: "charge", method: "x402", amount, currency: "usdc", description: tool.serviceName || tool.slug }],
    price: { mode: "fixed", currency: "USD", amount: usd },
    protocols: [{ x402: {} }, { mpp: { method: "tempo", intent: "charge", currency: "USDC" } }],
  };
}

function jsonContent(schema) {
  return { "application/json": { schema } };
}

function errorResponse(description) {
  return { description, content: jsonContent({ $ref: "#/components/schemas/ErrorResponse" }) };
}

async function loadTools() {
  const byPath = new Map();
  const files = fs.readdirSync(TOOL_DIR).filter((f) => f.endsWith(".mjs"));
  for (const f of files) {
    const mod = await import(pathToFileURL(path.join(TOOL_DIR, f)).href);
    for (const v of Object.values(mod)) {
      if (v && typeof v === "object" && v.slug && (v.outputSchema || v.run || v.path)) {
        const apiPath = (v.path || `/api/x402/${v.slug}`).replace(/^https:\/\/sipiteno\.com/, "");
        byPath.set(apiPath, v);
      }
    }
  }
  return byPath;
}

function paramSchema(tool, name, p) {
  const example = tool.exampleQuery ? tool.exampleQuery[name] : undefined;
  const type = p.type || (typeof example === "number" ? "number" : typeof example === "boolean" ? "boolean" : Array.isArray(example) ? "array" : "string");
  const schema = { type };
  if (p.enum) schema.enum = p.enum;
  if (p.pattern) schema.pattern = p.pattern;
  if (p.default !== undefined) schema.default = p.default;
  if (example !== undefined && example !== "") schema.example = example;
  return schema;
}

function canonicalParameters(tool) {
  return Object.entries(tool.params || {}).map(([name, p]) => {
    const param = {
      name,
      in: "query",
      required: (tool.required || []).includes(name),
      schema: paramSchema(tool, name, p || {}),
      description: (p && p.description) || PARAM_DESCRIPTIONS[name] || `${name} parameter`,
    };
    const example = tool.exampleQuery ? tool.exampleQuery[name] : undefined;
    if (example !== undefined && example !== "") param.example = example;
    return param;
  });
}

function canonicalRequestBody(tool) {
  const properties = {};
  for (const [name, p] of Object.entries(tool.params || {})) {
    properties[name] = {
      ...paramSchema(tool, name, p || {}),
      description: (p && p.description) || PARAM_DESCRIPTIONS[name] || `${name} parameter`,
    };
  }
  return {
    required: (tool.required || []).length > 0,
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties,
          required: tool.inputRequiredAnyOf
            ? (tool.required || []).filter((name) => !tool.inputRequiredAnyOf.includes(name))
            : tool.required || [],
          ...(tool.inputRequiredAnyOf ? { anyOf: tool.inputRequiredAnyOf.map((name) => ({ required: [name] })) } : {}),
          additionalProperties: false,
        },
        example: tool.exampleQuery || {},
      },
    },
  };
}

function previewPathFor(apiPath) {
  if (apiPath === "/api/x402/subject-line-length-preview") return "/api/x402/subject-line-length-free-preview";
  return apiPath === "/api/x402" ? "/api/x402-preview" : `${apiPath}-preview`;
}

function successSchema(tool, existing) {
  if (tool && tool.outputSchema && !isBareObjectSchema(tool.outputSchema)) return tool.outputSchema;
  if (tool && tool.outputExample) return schemaFromExample(tool.outputExample);
  if (existing && !isBareObjectSchema(existing)) return existing;
  return {
    type: "object",
    additionalProperties: true,
    properties: {
      result: { description: "Tool-specific JSON result" },
    },
  };
}

function fillParamDescriptions(op, tool) {
  if (!Array.isArray(op.parameters)) return;
  for (const p of op.parameters) {
    if (p.description) continue;
    const fromTool = tool && tool.params && tool.params[p.name] && tool.params[p.name].description;
    p.description = fromTool || PARAM_DESCRIPTIONS[p.name] || `${p.name} parameter`;
  }
}

function exampleForParam(tool, name, openapiParam) {
  const fromParam = tool && tool.params && tool.params[name];
  if (fromParam && fromParam.example !== undefined && fromParam.example !== "") return fromParam.example;
  const fromQuery = tool && tool.exampleQuery && tool.exampleQuery[name];
  if (fromQuery !== undefined && fromQuery !== "") return fromQuery;
  if (fromParam && fromParam.default !== undefined && fromParam.default !== "") return fromParam.default;
  if (openapiParam && openapiParam.schema && openapiParam.schema.default !== undefined && openapiParam.schema.default !== "") return openapiParam.schema.default;
  if (fromParam && Array.isArray(fromParam.enum) && fromParam.enum.length) return fromParam.enum[0];
  if (openapiParam && openapiParam.schema && Array.isArray(openapiParam.schema.enum) && openapiParam.schema.enum.length) return openapiParam.schema.enum[0];
  const desc = String((fromParam && fromParam.description) || (openapiParam && openapiParam.description) || "");
  const eg = desc.match(/\be\.g\.\s*([^\s,)]+)/i);
  if (eg) return eg[1];
  const def = desc.match(/\bdefaults?\s*[:=]?\s*([A-Za-z0-9._+-]+)/i);
  if (def && /^all$/i.test(def[1]) && name === "sources") return "wikipedia,crossref,openalex";
  if (def && !/^all$/i.test(def[1])) return def[1].replace(/[.,;:]+$/, "");
  const beforeDefault = desc.match(/\b([A-Za-z0-9._+-]+)\s*\(default\)/i);
  if (beforeDefault) return beforeDefault[1];
  const parenDefault = desc.match(/\(default\s+([^)]+)\)/i);
  if (parenDefault) return parenDefault[1].trim().replace(/[.,;:]+$/, "");
  const sendFlag = desc.match(/\bsend\s+[A-Za-z0-9_]+=([A-Za-z0-9._+-]+)/i);
  if (sendFlag) return sendFlag[1];
  const jsonHint = desc.match(/(\[[^\]]+\])/);
  if (jsonHint) return jsonHint[1];
  if (tool && (tool.slug === "x402-store-check" || tool.path === "/api/x402-store-check") && name === "domain") return "mudwtr.com";
  if (/\btrue\b/i.test(desc) && /\b(optional|when true|true to|true =)\b/i.test(desc)) return "true";
  if (name === "delimiter" && /,/.test(desc)) return ",";
  if (name === "evidence_urls" && tool && tool.exampleQuery && tool.exampleQuery.evidence_url) return tool.exampleQuery.evidence_url;
  if (name === "promise_url" && tool && tool.exampleQuery && tool.exampleQuery.url) {
    try { return new URL(tool.exampleQuery.url).origin + "/.well-known/x402-refund-promise"; } catch { /* ignore */ }
  }
  if (name === "domain" && tool && tool.exampleQuery && tool.exampleQuery.url) {
    try { return new URL(tool.exampleQuery.url).hostname; } catch { /* ignore */ }
  }
  return undefined;
}

function fillParamExamples(op, tool) {
  if (!Array.isArray(op.parameters) || !tool) return;
  for (const p of op.parameters) {
    const fromTool = tool.params && tool.params[p.name];
    p.schema = p.schema || { type: (fromTool && fromTool.type) || "string" };
    if (fromTool && fromTool.enum && !p.schema.enum) p.schema.enum = fromTool.enum;
    if (fromTool && fromTool.pattern && !p.schema.pattern) p.schema.pattern = fromTool.pattern;
    const example = exampleForParam(tool, p.name, p);
    if (example === undefined) continue;
    if (p.example === undefined || p.example === "") p.example = example;
    if (p.schema.example === undefined || p.schema.example === "") p.schema.example = example;
    if (!p.description && fromTool && fromTool.description) p.description = fromTool.description;
  }
}

function fillRequestBodyExample(op, tool) {
  if (!op || !tool || !tool.exampleQuery) return;
  const rb = op.requestBody && op.requestBody.content && op.requestBody.content["application/json"];
  if (!rb) return;
  if (rb.example === undefined) rb.example = tool.exampleQuery;
  rb.schema = rb.schema || { type: "object" };
  if (rb.schema.example === undefined) rb.schema.example = tool.exampleQuery;
}

const FLAGSHIP_CALL_EXAMPLES = {
  "/api/x402/vat-check": {
    slug: "vat-check",
    mcp: "vat_check",
    preview: "https://sipiteno.com/api/x402/vat-check-preview?vat=IE6388047V",
    paid: "https://sipiteno.com/api/x402/vat-check?vat=IE6388047V",
    arguments: { vat: "IE6388047V" },
    note: "Live EU VAT / VIES check (HTTP slug vat-check, MCP tool vat_check).",
  },
  "/api/x402/sanctions-screen": {
    slug: "sanctions-screen",
    mcp: "sanctions_screen",
    preview: "https://sipiteno.com/api/x402/sanctions-screen-preview?name=Viktor%20Bout&type=individual",
    paid: "https://sipiteno.com/api/x402/sanctions-screen?name=Viktor%20Bout&type=individual",
    arguments: { name: "Viktor Bout", type: "individual" },
    note: "OFAC SDN + Consolidated name screen.",
  },
  "/api/x402/vendor-legal-audit": {
    slug: "vendor-legal-audit",
    mcp: "vendor_legal_audit",
    preview: "https://sipiteno.com/api/x402/vendor-legal-audit-preview?domain=stripe.com",
    paid: "https://sipiteno.com/api/x402/vendor-legal-audit?domain=stripe.com",
    arguments: { domain: "stripe.com" },
    note: "Vendor Terms / Privacy / DPA clause audit.",
  },
};

function callExamplesFor(apiPath) {
  const spec = FLAGSHIP_CALL_EXAMPLES[apiPath];
  if (!spec) return null;
  const mcp = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: spec.mcp, arguments: spec.arguments },
  };
  return {
    note: spec.note,
    curl_preview: `curl -sS "${spec.preview}"`,
    curl_paid_402: `curl -sS -D - "${spec.paid}"`,
    mcp_tools_call: mcp,
    mcp_http: `curl -sS https://sipiteno.com/mcp -H "content-type: application/json" -d '${JSON.stringify(mcp)}'`,
  };
}

function isPreviewPath(apiPath) {
  // One paid slug itself ends in -preview. Registry membership wins.
  if (typeof paidByPath !== "undefined" && paidByPath.has(apiPath)) return false;
  return String(apiPath).endsWith("-preview") || apiPath === "/api/x402/source-search-preview";
}

function isPaidPath(apiPath, op) {
  if (isPreviewPath(apiPath)) return false;
  if (op && op["x-payment-info"]) return true;
  return String(apiPath).startsWith("/api/x402/");
}

const tools = await loadTools();
// PAID registry is authoritative for path, method, params and price.
const paidByPath = new Map();
for (const p of PAID) {
  const apiPath = p.tool.path || `/api/x402/${p.slug}`;
  paidByPath.set(apiPath, p);
  tools.set(apiPath, p.tool);
}
const oa = JSON.parse(fs.readFileSync(OA_PATH, "utf8"));
oa.paths = oa.paths || {};

// Remove stale paid paths that left the registry. Preview paths stay.
for (const apiPath of Object.keys(oa.paths)) {
  if (isPreviewPath(apiPath)) continue;
  if ((apiPath.startsWith("/api/x402/") || apiPath === "/api/x402" || apiPath === "/api/x402-store-check") && !paidByPath.has(apiPath)) {
    delete oa.paths[apiPath];
  }
}

// Add every missing paid path and refresh canonical operation fields.
for (const [apiPath, p] of paidByPath) {
  const tool = p.tool;
  const method = String(p.method || tool.method || "GET").toLowerCase();
  oa.paths[apiPath] = oa.paths[apiPath] || {};
  const methods = oa.paths[apiPath];
  if (!methods[method]) {
    const other = method === "post" ? methods.get : methods.post;
    methods[method] = other || {
      summary: tool.serviceName || p.slug,
      description: tool.description || p.slug,
      tags: (tool.tags || ["x402"]).slice(0, 5),
      responses: {},
    };
    if (other) delete methods[method === "post" ? "get" : "post"];
  }
  const op = methods[method];
  op.summary = op.summary || tool.serviceName || p.slug;
  op.description = tool.description || op.description || p.slug;
  op.tags = (tool.tags || op.tags || ["x402"]).slice(0, 5);
  op["x-sipiteno-preview"] = `https://sipiteno.com${previewPathFor(apiPath)}`;
  if (method === "post") {
    op.requestBody = canonicalRequestBody(tool);
    delete op.parameters;
  } else {
    op.parameters = canonicalParameters(tool);
    delete op.requestBody;
  }
}

// Duplicate summaries mislead agents choosing between tools (found live
// 2026-12-28: x402-seller-traction-benchmark carried the Split Payout Fit
// summary). A stale summary preserved above can collide; when it does,
// both colliding operations fall back to their registry serviceName.
{
  const bySummary = new Map();
  for (const [apiPath, p] of paidByPath) {
    const method = String(p.method || p.tool.method || "GET").toLowerCase();
    const op = oa.paths[apiPath]?.[method];
    if (!op?.summary) continue;
    if (!bySummary.has(op.summary)) bySummary.set(op.summary, []);
    bySummary.get(op.summary).push([op, p]);
  }
  for (const group of bySummary.values()) {
    if (group.length < 2) continue;
    for (const [op, p] of group) op.summary = p.tool.serviceName || p.slug;
  }
}

oa.openapi = oa.openapi || "3.1.0";
oa.components = oa.components || {};
oa.components.schemas = {
  ...(oa.components.schemas || {}),
  ErrorResponse: ERROR_RESPONSE,
  PreviewResponse: {
    type: "object",
    additionalProperties: true,
    properties: {
      preview: { type: "boolean" },
      charged: { type: "boolean" },
      result: { description: "Preview result payload" },
    },
  },
};
oa.components.securitySchemes = {
  x402Payment: {
    type: "apiKey",
    in: "header",
    name: "PAYMENT-SIGNATURE",
    description: "x402 v2 payment payload. Retry the same request after HTTP 402 with this header (or X-PAYMENT).",
  },
  mppPayment: {
    type: "apiKey",
    in: "header",
    name: "Authorization",
    description: "MPP payment credential. HTTP 402 includes WWW-Authenticate: Payment; retry with Authorization: Payment <credential>.",
  },
};

function convertNullable(node) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const item of node) convertNullable(item); return; }
  if (node.nullable === true) {
    const base = node.type;
    if (typeof base === "string") node.type = [base, "null"];
    else if (Array.isArray(base) && !base.includes("null")) node.type = [...base, "null"];
    delete node.nullable;
  }
  for (const v of Object.values(node)) convertNullable(v);
}

for (const [apiPath, methods] of Object.entries(oa.paths || {})) {
  const tool = tools.get(apiPath);
  if (tool && (tool.method || "GET") === "POST" && methods.get && !methods.post) {
    methods.post = methods.get;
    delete methods.get;
    if (methods.post && methods.post.operationId) methods.post.operationId = String(methods.post.operationId).replace(/^get_/, "post_");
  }
}

// Outcome-bundle preview twins must be first-class OpenAPI paths (free, no 402).
const BUNDLE_PREVIEW_SLUGS = [
  "bundle-payee-clearance",
  "bundle-vendor-onboarding",
  "bundle-x402-seller-audit",
  "counterparty-dossier",
];
for (const slug of BUNDLE_PREVIEW_SLUGS) {
  const paidPath = `/api/x402/${slug}`;
  const previewPath = `${paidPath}-preview`;
  const paid = oa.paths[paidPath];
  if (!paid) continue;
  const method = paid.get ? "get" : paid.post ? "post" : null;
  if (!method) continue;
  const src = paid[method];
  oa.paths[previewPath] = {
    [method]: {
      summary: `${src.summary || slug} preview`,
      description: "Free preview of the paid bundle. charged is always false. This route is not billed.",
      parameters: src.parameters,
      responses: {
        "200": { description: "Free preview result. charged is always false." },
        "400": (src.responses && src.responses["400"]) || { description: "Invalid input" },
      },
    },
  };
}

const seenIds = new Set();
for (const [apiPath, methods] of Object.entries(oa.paths || {})) {
  const tool = tools.get(apiPath) || tools.get(apiPath.replace(/-preview$/, ""));
  for (const [method, op] of Object.entries(methods)) {
    if (!op || typeof op !== "object" || method.startsWith("x-")) continue;
    let id = operationIdFor(method, apiPath);
    if (seenIds.has(id)) id = `${id}_${seenIds.size}`;
    seenIds.add(id);
    op.operationId = id;
    fillParamDescriptions(op, tool);

    if (tool && tool.params && (!op.parameters || !op.parameters.length) && (tool.method || "GET") !== "POST") {
      op.parameters = Object.entries(tool.params).map(([name, p]) => ({
        name,
        in: "query",
        required: (tool.required || []).includes(name),
        schema: { type: p.type || "string" },
        description: (p && p.description) || PARAM_DESCRIPTIONS[name] || `${name} parameter`,
      }));
    }
    // Keep corrected input metadata in sync for tools whose published schema
    // previously omitted accepted inputs or alternative requirements.
    if (tool && ["vendor-legal-audit", "fatca-giin-check", "list402", "bundle-payee-clearance"].includes(tool.slug)) {
      const alternatives = tool.inputRequiredAnyOf;
      const isRequired = (name) => (tool.required || []).includes(name) && !(alternatives || []).includes(name);
      if (Array.isArray(op.parameters) && (tool.method || "GET") !== "POST") {
        op.parameters = structuredClone(op.parameters);
        for (const canonical of canonicalParameters(tool)) {
          const existing = op.parameters.find((p) => p.in === "query" && p.name === canonical.name);
          if (!existing) {
            op.parameters.push(canonical);
            continue;
          }
          const p = tool.params[canonical.name];
          existing.required = isRequired(canonical.name);
          existing.schema = { ...(existing.schema || {}), type: canonical.schema.type };
          if (p.enum) existing.schema.enum = p.enum;
        }
      }
      if (tool.method === "POST") {
        const media = op.requestBody && op.requestBody.content && op.requestBody.content["application/json"];
        if (media && media.schema) {
          const canonical = canonicalRequestBody(tool).content["application/json"].schema;
          media.schema.properties = media.schema.properties || {};
          for (const [name, p] of Object.entries(tool.params)) {
            const existing = media.schema.properties[name];
            if (!existing) media.schema.properties[name] = canonical.properties[name];
            else {
              existing.type = canonical.properties[name].type;
              if (p.enum) existing.enum = p.enum;
            }
            if (op["x-sipiteno-params"]) {
              op["x-sipiteno-params"][name] = { ...(op["x-sipiteno-params"][name] || {}), type: canonical.properties[name].type };
              if (p.enum) op["x-sipiteno-params"][name].enum = p.enum;
            }
          }
          media.schema.required = canonical.required;
          if (canonical.anyOf) media.schema.anyOf = structuredClone(canonical.anyOf);
        }
      }
      if (alternatives) {
        // OpenAPI lists GET parameters separately, so describe the alternative
        // requirement on each parameter and publish the combined query schema.
        const sentence = "Provide " + alternatives.join(" or ") + " (at least one is required).";
        for (const p of op.parameters || []) {
          if (p.in !== "query" || !alternatives.includes(p.name)) continue;
          const base = (tool.params[p.name] && tool.params[p.name].description) || p.description || p.name;
          p.description = base.replace(/\.\s*$/, "") + ". " + sentence;
        }
        if (!String(op.description || "").includes(sentence)) {
          op.description = (String(op.description || "").trim() + " " + sentence).trim();
        }
        op["x-sipiteno-query-schema"] = { type: "object", anyOf: alternatives.map((name) => ({ required: [name] })) };
      }
    }
    if (tool) fillParamExamples(op, tool);
    if (tool) fillRequestBodyExample(op, tool);
    const callExamples = callExamplesFor(apiPath);
    if (callExamples) op["x-sipiteno-call-examples"] = callExamples;

    op.responses = op.responses || {};
    const preview = isPreviewPath(apiPath);
    const paid = !preview && paidByPath.has(apiPath);

    if (paid && tool && tool.priceAtomic !== undefined) {
      // Always refresh: filling only when missing let a stale $0.15 bundle
      // price survive on agent-payee-checks while live price was $0.02.
      op["x-payment-info"] = paymentInfo(tool);
    } else if (preview) {
      delete op["x-payment-info"];
    }
    if (paid) {
      op.security = [{ x402Payment: [] }, { mppPayment: [] }];
    } else {
      delete op.security;
    }

    const existing200 = op.responses["200"] && op.responses["200"].content && op.responses["200"].content["application/json"]
      ? op.responses["200"].content["application/json"].schema
      : null;
    const schema200 = preview
      ? (existing200 && !isBareObjectSchema(existing200) ? existing200 : { $ref: "#/components/schemas/PreviewResponse" })
      : successSchema(tool, existing200);
    op.responses["200"] = {
      description: (op.responses["200"] && op.responses["200"].description) || (preview ? "Free preview result. charged is always false." : "Successful paid result"),
      content: jsonContent(schema200),
    };

    if (preview) delete op.responses["402"];
    else if (paid || op.responses["402"]) {
      op.responses["402"] = {
        description: "Payment Required",
        content: jsonContent({ $ref: "#/components/schemas/ErrorResponse" }),
      };
    }

    op.responses["400"] = op.responses["400"] && op.responses["400"].content
      ? { ...op.responses["400"], description: op.responses["400"].description || "Invalid input", content: jsonContent({ $ref: "#/components/schemas/ErrorResponse" }) }
      : errorResponse("Invalid input");

    for (const code of Object.keys(op.responses)) {
      if (!/^4\d\d$/.test(code) && code !== "424") continue;
      const current = op.responses[code] || {};
      op.responses[code] = {
        description: current.description || (code === "402" ? "Payment Required" : code === "424" ? "Upstream unavailable or timed out" : `HTTP ${code}`),
        content: jsonContent({ $ref: "#/components/schemas/ErrorResponse" }),
      };
    }

    if (paid) {
      op.responses["424"] = errorResponse("Upstream unavailable or timed out");
      const upstreamDocs = {
  "source-search": {
    "503": "Every upstream search source failed or timed out, or CDP credentials are missing (charged: false; no payment was taken), or payment settlement failed after verification (charged: \"unknown\"; retry after 60 seconds and do not re-sign). No result is returned."
  },
  "x402-store-check": {
    "503": "Payment settlement failed after verification, or its outcome is uncertain (settlement pending, timeout or malformed facilitator response; charged: \"unknown\"; retry after 60 seconds and do not re-sign). No result is returned."
  },
  "x402-translate": {
    "502": "Translation provider failed, timed out, reached its quota, or returned an incomplete translation. No payment was taken (charged: false).",
    "424": "Upstream unavailable or timed out. No payment was taken (charged: false)."
  },
  "weather-forecast": {
    "502": "Geocoding or forecast provider failed, timed out, or returned incomplete data. No payment was taken (charged: false).",
    "424": "Upstream unavailable or timed out. No payment was taken (charged: false)."
  },
  "x402-test-buy-readiness": {
    "502": "Upstream request could not be completed. No payment was taken (charged: false).",
    "424": "DNS lookup failed, or no probe of the target endpoint returned a readable response. No payment was taken (charged: false)."
  }
};
      const docSlug = apiPath.replace(/^\/api\/x402(?:\/|-)/, "");
      if ((apiPath === "/api/x402/" + docSlug || apiPath === "/api/x402-" + docSlug) && Object.hasOwn(upstreamDocs, docSlug)) {
        for (const [code, description] of Object.entries(upstreamDocs[docSlug])) op.responses[code] = errorResponse(description);
        if (docSlug === "source-search") delete op.responses["502"]; // upstream search-provider failure is documented as 503
        if (docSlug === "x402-test-buy-readiness") op.responses["200"].description = "Paid readiness result. If at least one probe of the target endpoint returns a readable response, the result is scored and charged even when other probes fail.";
      }
    }
  }
}

convertNullable(oa);
oa.paths = Object.fromEntries(Object.entries(oa.paths).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(OA_PATH, JSON.stringify(oa, null, 2) + "\n");
console.log("wrote", OA_PATH, "paths", Object.keys(oa.paths).length, "operationIds", seenIds.size);
