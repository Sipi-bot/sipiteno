// openapi-agent-readiness-audit ($0.03 proposed): Postman / Spectral style API governance scored for AI agents.
// Fetches an OpenAPI 3.x or Swagger 2.0 document (JSON or YAML, URL or ?domain= -> common spec paths) and scores
// how usable it is for an LLM/agent tool caller: operationIds, descriptions, schemas, auth clarity, errors, 402/429 docs.
import YAML from "yaml";
import { guardedFetch, readCapped, parsePublicUrl, cleanDomain, UA } from "./clones-shared.mjs";

export const DISCLAIMER = "Static analysis of the published API description; it does not call the API. Scores are heuristics for agent usability, not a certification.";
const MAX_BYTES = 8_000_000;
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const DISCOVERY_PATHS = ["/openapi.json", "/openapi.yaml", "/.well-known/openapi.json", "/swagger.json", "/api/openapi.json", "/api-docs", "/v3/api-docs", "/swagger/v1/swagger.json"];

export function validateQuery(q = {}) {
  const url = String(q.url ?? "").trim();
  const domain = String(q.domain ?? "").trim();
  if (!url && !domain) return { ok: false, error: "missing_url", hint: "Provide ?url=https://api.example.com/openapi.json or ?domain=example.com" };
  if (url) {
    const p = parsePublicUrl(url);
    if (!p.ok) return { ok: false, error: p.error, hint: "url must be a public http(s) URL on port 80 or 443 without credentials" };
    return { ok: true, value: { url: p.url.toString(), domain: null } };
  }
  const d = cleanDomain(domain);
  if (!d) return { ok: false, error: "invalid_domain", hint: "domain must be a public DNS name" };
  return { ok: true, value: { url: null, domain: d } };
}

export function parseSpec(text) {
  const t = String(text).replace(/^\uFEFF/, "").trim();
  if (!t) return { error: "empty_document" };
  if (/^\s*</.test(t)) return { error: "html_not_spec" };
  try { return { doc: JSON.parse(t), format: "json" }; } catch {}
  try {
    const doc = YAML.parse(t, { maxAliasCount: 200, prettyErrors: false });
    if (doc && typeof doc === "object") return { doc, format: "yaml" };
    return { error: "not_an_object" };
  } catch (e) { return { error: "parse_failed", details: String(e.message || e).slice(0, 120) }; }
}

function resolveRef(doc, node, seen = new Set()) {
  let n = node, hops = 0;
  while (n && typeof n === "object" && typeof n.$ref === "string" && hops < 10) {
    const ref = n.$ref;
    if (!ref.startsWith("#/") || seen.has(ref)) return n;
    seen.add(ref);
    n = ref.slice(2).split("/").reduce((o, k) => (o && typeof o === "object" ? o[decodeURIComponent(k.replace(/~1/g, "/").replace(/~0/g, "~"))] : undefined), doc);
    hops++;
  }
  return n;
}

function schemaStats(doc, schema, depth = 0, acc = { props: 0, described: 0, looseObjects: 0, typed: 0 }) {
  const s = resolveRef(doc, schema);
  if (!s || typeof s !== "object" || depth > 6) return acc;
  for (const sub of ["allOf", "oneOf", "anyOf"]) if (Array.isArray(s[sub])) sub.forEach((x) => schemaStats(doc, x, depth + 1, acc));
  if (s.properties && typeof s.properties === "object") {
    for (const p of Object.values(s.properties)) {
      acc.props++;
      const pr = resolveRef(doc, p);
      if (pr && typeof pr === "object") { if (pr.description) acc.described++; if (pr.type || pr.$ref || pr.oneOf || pr.anyOf || pr.allOf || pr.enum) acc.typed++; }
      schemaStats(doc, p, depth + 1, acc);
    }
    if (s.additionalProperties === undefined || s.additionalProperties === true) acc.looseObjects++;
  }
  if (s.items) schemaStats(doc, s.items, depth + 1, acc);
  return acc;
}

export function auditSpec(doc) {
  const version = doc.openapi ? String(doc.openapi) : doc.swagger ? String(doc.swagger) : null;
  const isSwagger2 = Boolean(doc.swagger && !doc.openapi);
  const paths = doc.paths && typeof doc.paths === "object" ? doc.paths : {};
  const ops = [];
  for (const [p, item0] of Object.entries(paths)) {
    const item = resolveRef(doc, item0);
    if (!item || typeof item !== "object") continue;
    for (const m of METHODS) {
      if (item[m] && typeof item[m] === "object") ops.push({ path: p, method: m.toUpperCase(), op: item[m], pathItem: item });
    }
  }
  const globalSecurity = Array.isArray(doc.security) ? doc.security : null;
  const schemes = isSwagger2 ? doc.securityDefinitions || {} : (doc.components && doc.components.securitySchemes) || {};
  const ids = new Map();
  const per = [];
  const totals = { ops: ops.length, withOperationId: 0, withDescription: 0, params: 0, paramsDescribed: 0, with2xxSchema: 0, with4xx: 0, withErrorSchema: 0, with429: 0, with402: 0, secured: 0, requestBodies: 0, requestBodiesDescribed: 0, deprecated: 0 };
  const schemaAgg = { props: 0, described: 0, looseObjects: 0, typed: 0 };
  for (const { path, method, op, pathItem } of ops) {
    const issues = [];
    if (op.deprecated) totals.deprecated++;
    if (op.operationId && /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(String(op.operationId))) { totals.withOperationId++; ids.set(op.operationId, (ids.get(op.operationId) || 0) + 1); }
    else issues.push(op.operationId ? "invalid_operationId" : "missing_operationId");
    const desc = String(op.description || op.summary || "").trim();
    if (desc.length >= 10) totals.withDescription++; else issues.push("missing_or_short_description");
    const params = [...(Array.isArray(pathItem.parameters) ? pathItem.parameters : []), ...(Array.isArray(op.parameters) ? op.parameters : [])].map((x) => resolveRef(doc, x)).filter(Boolean);
    let bodyParams = 0;
    for (const prm of params) {
      if (prm.in === "body" && prm.schema) { bodyParams++; schemaStats(doc, prm.schema, 0, schemaAgg); continue; }
      totals.params++;
      if (String(prm.description || "").trim().length >= 3) totals.paramsDescribed++;
      if (prm.schema) schemaStats(doc, prm.schema, 0, schemaAgg);
    }
    const rb = op.requestBody ? resolveRef(doc, op.requestBody) : null;
    if (rb) {
      totals.requestBodies++;
      const content = rb.content || {};
      const media = content["application/json"] || Object.values(content)[0];
      if (media && media.schema) schemaStats(doc, media.schema, 0, schemaAgg);
      if (String(rb.description || "").trim() || (media && media.schema)) totals.requestBodiesDescribed++;
    }
    if (params.length - bodyParams > totals.params) {}
    const responses = op.responses && typeof op.responses === "object" ? op.responses : {};
    const codes = Object.keys(responses);
    const ok2xx = codes.filter((c) => /^2/.test(c) || c === "default");
    const has2xxSchema = ok2xx.some((c) => { const r = resolveRef(doc, responses[c]); return r && (r.schema || (r.content && Object.values(r.content).some((mm) => mm && mm.schema))); });
    if (has2xxSchema) totals.with2xxSchema++; else issues.push("no_2xx_response_schema");
    const c4 = codes.filter((c) => /^4/.test(c));
    if (c4.length) totals.with4xx++; else issues.push("no_4xx_responses_documented");
    const errSchema = [...c4, ...codes.filter((c) => c === "default")].some((c) => { const r = resolveRef(doc, responses[c]); return r && (r.schema || (r.content && Object.values(r.content).some((mm) => mm && mm.schema))); });
    if (errSchema) totals.withErrorSchema++;
    if (codes.includes("429")) totals.with429++;
    if (codes.includes("402")) totals.with402++;
    const sec = Array.isArray(op.security) ? op.security : globalSecurity;
    if (sec && sec.length && sec.some((s) => s && Object.keys(s).length)) totals.secured++;
    per.push({ path, method, operationId: op.operationId || null, issues });
  }
  const dupIds = [...ids.entries()].filter(([, n]) => n > 1).map(([id]) => id);
  const n = Math.max(1, ops.length);
  const pct = (x, d = n) => Math.round((x / Math.max(1, d)) * 100);
  const servers = isSwagger2 ? (doc.host ? [(doc.schemes && doc.schemes[0] || "https") + "://" + doc.host + (doc.basePath || "")] : []) : (Array.isArray(doc.servers) ? doc.servers.map((s) => s && s.url).filter(Boolean) : []);
  const schemeList = Object.entries(schemes).map(([name, s0]) => { const s = resolveRef(doc, s0) || {}; return { name, type: s.type || null, scheme: s.scheme || null, in: s.in || null, described: Boolean(s.description) }; });
  const descText = JSON.stringify(doc.info || {}) + " " + JSON.stringify(Object.values(paths).slice(0, 200));
  const metrics = {
    operations: ops.length,
    operation_id_pct: pct(totals.withOperationId),
    duplicate_operation_ids: dupIds,
    description_pct: pct(totals.withDescription),
    parameter_description_pct: totals.params ? pct(totals.paramsDescribed, totals.params) : 100,
    parameters: totals.params,
    success_response_schema_pct: pct(totals.with2xxSchema),
    client_error_documented_pct: pct(totals.with4xx),
    error_schema_pct: pct(totals.withErrorSchema),
    rate_limit_429_documented_pct: pct(totals.with429),
    payment_402_documented_operations: totals.with402,
    secured_operations_pct: pct(totals.secured),
    security_schemes: schemeList,
    schema_property_description_pct: schemaAgg.props ? pct(schemaAgg.described, schemaAgg.props) : 100,
    schema_properties: schemaAgg.props,
    objects_allowing_extra_properties: schemaAgg.looseObjects,
    servers,
    mentions_rate_limit: /rate[- ]?limit|throttl/i.test(descText),
    mentions_payment: /\b402\b|payment required|x402|\bmpp\b/i.test(descText),
    deprecated_operations: totals.deprecated,
  };
  // Weighted score out of 100.
  const parts = [
    ["operation_ids", 18, metrics.operation_id_pct - (dupIds.length ? 20 : 0)],
    ["descriptions", 14, metrics.description_pct],
    ["parameter_descriptions", 12, metrics.parameter_description_pct],
    ["success_schemas", 12, metrics.success_response_schema_pct],
    ["error_docs", 10, (metrics.client_error_documented_pct + metrics.error_schema_pct) / 2],
    ["schema_property_descriptions", 8, metrics.schema_property_description_pct],
    ["auth_clarity", 10, schemeList.length ? (globalSecurity || ops.some((o) => Array.isArray(o.op.security)) ? 100 : 50) : 30],
    ["servers", 6, servers.length ? 100 : 0],
    ["rate_limit_docs", 6, metrics.rate_limit_429_documented_pct > 0 || metrics.mentions_rate_limit ? 100 : 0],
    ["info_metadata", 4, doc.info && doc.info.title && doc.info.version ? 100 : 0],
  ];
  const breakdown = parts.map(([k, w, v]) => ({ check: k, weight: w, score_pct: Math.max(0, Math.min(100, Math.round(v))) }));
  const score = Math.round(breakdown.reduce((s, b) => s + (b.weight * b.score_pct) / 100, 0));
  const fixes = [];
  if (metrics.operation_id_pct < 100) fixes.push("Add a unique operationId to every operation so agents can name tools.");
  if (dupIds.length) fixes.push("Rename duplicate operationIds: " + dupIds.slice(0, 5).join(", "));
  if (metrics.description_pct < 90) fixes.push("Describe what each operation does and when to use it (summary or description, 10+ chars).");
  if (metrics.parameter_description_pct < 90) fixes.push("Describe every parameter, including format and example values.");
  if (metrics.success_response_schema_pct < 90) fixes.push("Declare response schemas for 2xx responses so agents can parse results.");
  if (metrics.error_schema_pct < 50) fixes.push("Document 4xx error responses with a consistent error schema.");
  if (!schemeList.length) fixes.push("Declare securitySchemes (or state explicitly that the API is public / pay-per-call).");
  if (!servers.length) fixes.push("Declare servers so agents know the base URL.");
  if (!(metrics.rate_limit_429_documented_pct > 0 || metrics.mentions_rate_limit)) fixes.push("Document rate limits and 429 responses.");
  const worst = per.filter((o) => o.issues.length).sort((a, b) => b.issues.length - a.issues.length).slice(0, 15);
  return { spec_version: version, spec_flavor: isSwagger2 ? "swagger-2.0" : "openapi-" + (version || "unknown"), title: doc.info && doc.info.title || null, api_version: doc.info && doc.info.version || null, score, verdict: score >= 80 ? "agent_ready" : score >= 55 ? "usable_with_gaps" : "hard_for_agents", breakdown, metrics, fixes, operations_with_issues: worst };
}

async function get(url, deps) {
  try {
    const { response, finalUrl } = await guardedFetch(url, { headers: { "User-Agent": UA, Accept: "application/json, application/yaml, text/yaml, */*;q=0.5" } }, { ...deps, timeoutMs: 12000 });
    const body = await readCapped(response, MAX_BYTES);
    return { status: response.status, finalUrl, text: body.text, truncated: body.truncated, contentType: response.headers.get("content-type") || "" };
  } catch (e) { return { error: String(e && e.message || e) }; }
}

export async function runOpenapiAudit(val, deps = {}) {
  const attempts = [];
  let hit = null, reachable = false, blocked = false;
  const urls = val.url ? [val.url] : DISCOVERY_PATHS.map((p) => "https://" + val.domain + p);
  for (const u of urls) {
    const r = await get(u, deps);
    if (r.error) { attempts.push({ url: u, error: r.error }); if (r.error === "host_not_allowed") blocked = true; continue; }
    reachable = true;
    attempts.push({ url: u, status: r.status, final_url: r.finalUrl, content_type: r.contentType });
    if (r.status !== 200) continue;
    const p = parseSpec(r.text);
    if (p.doc && (p.doc.openapi || p.doc.swagger) && p.doc.paths) { hit = { r, p, u }; break; }
  }
  if (blocked && !reachable) return { ok: false, status: 400, error: "host_not_allowed", note: "Target resolves to a non-public address; no payment was taken." };
  if (!reachable) return { ok: false, status: 424, error: "target_unreachable", details: attempts.map((a) => a.error).filter(Boolean).join("; ").slice(0, 160), note: "Target did not answer; no payment was taken." };
  if (!hit) return { ok: false, status: 422, error: "openapi_spec_not_found", details: attempts.slice(0, 8), note: "No parseable OpenAPI/Swagger document found; no payment was taken." };
  if (hit.r.truncated) return { ok: false, status: 422, error: "spec_too_large", details: "spec exceeds " + MAX_BYTES + " bytes", note: "Spec too large to audit; no payment was taken." };
  const a = auditSpec(hit.p.doc);
  if (!a.metrics.operations) return { ok: false, status: 422, error: "spec_has_no_operations", note: "Spec declares no operations; no payment was taken." };
  return { ok: true, result: { input: val.url ? { url: val.url } : { domain: val.domain }, spec_url: hit.r.finalUrl, format: hit.p.format, attempts: val.url ? undefined : attempts, ...a, checked_at: new Date().toISOString(), disclaimer: DISCLAIMER } };
}

export const openapiAgentReadinessAuditTool = {
  slug: "openapi-agent-readiness-audit",
  path: "/api/x402/openapi-agent-readiness-audit",
  method: "GET",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno OpenAPI Agent-Readiness Audit",
  tags: ["openapi", "swagger", "api-governance", "agents", "mcp", "developer-tools", "lint"],
  description: "openapi-agent-readiness-audit: scores how well an OpenAPI 3.x or Swagger 2.0 spec (JSON or YAML) works for AI agent tool callers. Send url= of the spec or domain= to try common spec paths. Returns a 0-100 score, verdict, metrics for operationIds, descriptions, schemas, auth and errors, plus concrete fixes. $0.03 USDC per call on Base/BSC or MPP. Not charged when no parseable spec is found.",
  params: {
    url: { description: "URL of an OpenAPI/Swagger JSON or YAML document" },
    domain: { description: "Domain to probe for a spec at common paths (used when url is absent)" },
  },
  required: [],
  exampleInput: { url: "https://petstore3.swagger.io/api/v3/openapi.json" },
  exampleQuery: { url: "https://petstore3.swagger.io/api/v3/openapi.json" },
  outputSchema: {
    type: "object",
    properties: {
      spec_url: { type: "string" },
      spec_version: { type: "string" },
      score: { type: "integer" },
      verdict: { type: "string" },
      metrics: { type: "object" },
    },
    required: ["spec_url", "score", "verdict", "metrics"],
  },
  outputExample: { spec_url: "https://petstore3.swagger.io/api/v3/openapi.json", spec_version: "3.0.4", score: 71, verdict: "usable_with_gaps", metrics: { operations: 19, operation_id_pct: 100 } },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runOpenapiAudit(q, deps); },
};
