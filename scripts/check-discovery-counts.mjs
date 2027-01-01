#!/usr/bin/env node
// Fail CI if any discovery surface drifts from the paid route registry.
import { readFileSync, existsSync } from "node:fs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import catalogPreview from "../api/x402-preview.mjs";
import { baseFacilitatorDiscovery, discoveryHowto } from "../api/_lib/x402-paid.mjs";

const paid = PAID.length;
const mcp = toolList().length;
const errors = [];

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

const agent = readJson("public/agent.json");
if (!String(agent.description || "").includes(String(paid))) {
  errors.push(`public/agent.json description does not mention ${paid}`);
}

const wkAgent = readJson("public/.well-known/agent.json");
if (!String(wkAgent.description || "").includes(String(paid))) {
  errors.push(`public/.well-known/agent.json description does not mention ${paid} (got: ${wkAgent.description})`);
}

const expectedFacilitator = baseFacilitatorDiscovery(process.env);
const expectedHowto = discoveryHowto(process.env);
for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  if (!existsSync(f)) continue;
  const d = readJson(f);
  if ((d.resources || []).length !== paid) errors.push(`${f} resources ${(d.resources || []).length} != ${paid}`);
  if (Array.isArray(d.services) && d.services.length !== paid) errors.push(`${f} services ${d.services.length} != ${paid}`);
  if (!d.facilitator || d.facilitator.default !== expectedFacilitator.url) {
    errors.push(`${f} facilitator.default ${d.facilitator && d.facilitator.default} != ${expectedFacilitator.url}`);
  }
  if (d.howto !== expectedHowto) errors.push(`${f} howto does not name ${expectedFacilitator.name}`);
}

const postman = readJson("public/postman_collection.json");
function countPaid(items) {
  let n = 0;
  for (const it of items || []) {
    if (it.item) n += countPaid(it.item);
    else if (it.request) {
      const raw = typeof it.request.url === "string" ? it.request.url : (it.request.url && it.request.url.raw) || "";
      if (PAID.some((p) => String(raw).replace("https://sipiteno.com", "") === (p.tool.path || `/api/x402/${p.slug}`))) n++;
    }
  }
  return n;
}
const postmanPaid = countPaid(postman.item);
if (postmanPaid !== paid) errors.push(`postman paid requests ${postmanPaid} != ${paid}`);
if (!String(postman.info && postman.info.description || "").includes(String(paid))) {
  errors.push(`postman description does not mention ${paid}`);
}

const html = readFileSync("public/x402-catalog.html", "utf8");
const m = html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@type":"ItemList"[\s\S]*?)<\/script>/);
if (!m) errors.push("x402-catalog.html missing ItemList JSON-LD");
else {
  const ld = JSON.parse(m[1]);
  const n = (ld.itemListElement || []).length;
  if (ld.numberOfItems !== paid) errors.push(`catalog JSON-LD numberOfItems ${ld.numberOfItems} != ${paid}`);
  if (n !== paid) errors.push(`catalog JSON-LD itemListElement ${n} != ${paid}`);
}

const oa = readJson("public/openapi.json");
let nullable = 0;
(function walk(x) {
  if (!x || typeof x !== "object") return;
  if (Array.isArray(x)) { x.forEach(walk); return; }
  if (x.nullable === true) nullable++;
  Object.values(x).forEach(walk);
})(oa);
if (nullable) errors.push(`openapi.json still has ${nullable} nullable:true fields`);

// Exact parity, not only counts. A same-count stale surface is still drift.
const paidPaths = PAID.map((p) => p.tool.path || `/api/x402/${p.slug}`);
const paidPathSet = new Set(paidPaths);
if (paidPathSet.size !== paid) errors.push(`PAID registry has duplicate paths: ${paidPathSet.size} unique != ${paid}`);

for (const f of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
  if (!existsSync(f)) continue;
  const d = readJson(f);
  const resources = new Map((d.resources || []).map((r) => [r.path || String(r.url || "").replace("https://sipiteno.com", ""), r]));
  const services = new Map((d.services || []).map((s) => [String(s.endpoint || "").replace("https://sipiteno.com", ""), s]));
  for (const p of PAID) {
    const path = p.tool.path || `/api/x402/${p.slug}`;
    const method = p.method || p.tool.method || "GET";
    const r = resources.get(path);
    const s = services.get(path);
    if (!r) { errors.push(`${f} resource missing ${path}`); continue; }
    if (!s) { errors.push(`${f} service missing ${path}`); continue; }
    if (r.method !== method || s.method !== method) errors.push(`${f} ${path} method resource=${r.method} service=${s.method} != ${method}`);
    if (String(r.accepts?.[0]?.amount) !== String(p.tool.priceAtomic)) errors.push(`${f} ${path} resource amount ${r.accepts?.[0]?.amount} != ${p.tool.priceAtomic}`);
    if (Number(s.price_atomic) !== Number(p.tool.priceAtomic)) errors.push(`${f} ${path} service price_atomic ${s.price_atomic} != ${p.tool.priceAtomic}`);
    if (!r.category || r.category !== s.category) errors.push(`${f} ${path} category resource=${r.category} service=${s.category}`);
    if (!r.preview || r.preview !== s.preview) errors.push(`${f} ${path} preview resource=${r.preview} service=${s.preview}`);
    if (!r.path || !r.output || !r.network || !r.asset) errors.push(`${f} ${path} resource shape incomplete`);
    if ((r.serviceName || "").length > 32 || (s.serviceName || "").length > 32) errors.push(`${f} ${path} serviceName over 32 chars`);
    if ((r.tags || []).length > 5 || (r.tags || []).some((t) => String(t).length > 32)) errors.push(`${f} ${path} tags over Bazaar limits`);
  }
  for (const path of resources.keys()) if (!paidPathSet.has(path)) errors.push(`${f} stale resource ${path}`);
  for (const path of services.keys()) if (!paidPathSet.has(path)) errors.push(`${f} stale service ${path}`);
}

function postmanPaths(items, out = []) {
  for (const it of items || []) {
    if (it.item) postmanPaths(it.item, out);
    else if (it.request) {
      const raw = typeof it.request.url === "string" ? it.request.url : (it.request.url && it.request.url.raw) || "";
      out.push(String(raw).replace("https://sipiteno.com", ""));
    }
  }
  return out;
}
const pmPaths = postmanPaths(postman.item);
for (const path of paidPaths) if (!pmPaths.includes(path)) errors.push(`postman missing ${path}`);
for (const path of pmPaths) if (!paidPathSet.has(path)) errors.push(`postman stale ${path}`);

for (const p of PAID) {
  const path = p.tool.path || `/api/x402/${p.slug}`;
  const method = String(p.method || p.tool.method || "GET").toLowerCase();
  const op = oa.paths[path] && oa.paths[path][method];
  if (!op) { errors.push(`openapi ${path} missing ${method.toUpperCase()}`); continue; }
  const amount = op["x-payment-info"]?.offers?.[0]?.amount;
  if (String(amount) !== String(p.tool.priceAtomic)) errors.push(`openapi ${path} x-payment-info amount ${amount} != ${p.tool.priceAtomic}`);
  const expectedParams = Object.keys(p.tool.params || {}).sort();
  const actualParams = method === "post"
    ? Object.keys(op.requestBody?.content?.["application/json"]?.schema?.properties || {}).sort()
    : (op.parameters || []).map((x) => x.name).sort();
  if (JSON.stringify(actualParams) !== JSON.stringify(expectedParams)) {
    errors.push(`openapi ${path} params ${actualParams.join(",")} != ${expectedParams.join(",")}`);
  }
  const required = method === "post"
    ? (op.requestBody?.content?.["application/json"]?.schema?.required || [])
    : (op.parameters || []).filter((x) => x.required).map((x) => x.name);
  const alternatives = p.tool.inputRequiredAnyOf || [];
  const expectedRequired = (p.tool.required || []).filter((name) => !alternatives.includes(name));
  if (JSON.stringify([...required].sort()) !== JSON.stringify([...expectedRequired].sort())) {
    errors.push("openapi " + path + " required " + required.join(",") + " != " + expectedRequired.join(","));
  }
  if (alternatives.length) {
    const actual = method === "post"
      ? op.requestBody?.content?.["application/json"]?.schema?.anyOf
      : op["x-sipiteno-query-schema"]?.anyOf;
    const expected = alternatives.map((name) => ({ required: [name] }));
    if (JSON.stringify(actual) !== JSON.stringify(expected)) errors.push("openapi " + path + " alternative required inputs differ");
  }
  if (!op["x-sipiteno-preview"]) errors.push(`openapi ${path} missing preview link`);
}
for (const path of Object.keys(oa.paths || {})) {
  if (path.endsWith("-preview") && !paidPathSet.has(path)) continue;
  if ((path.startsWith("/api/x402/") || path === "/api/x402" || path === "/api/x402-store-check") && !paidPathSet.has(path)) {
    errors.push(`openapi stale paid path ${path}`);
  }
}

const res = {
  code: 0, body: undefined,
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
  setHeader() {},
  end() { return this; },
};
await catalogPreview({ method: "GET", headers: {}, query: {} }, res);
if (!res.body || res.body.count !== paid) errors.push(`/api/x402-preview count ${res.body && res.body.count} != ${paid}`);

if (mcp !== paid + 1) errors.push(`MCP tools ${mcp} != paid+1 (${paid + 1})`);

if (errors.length) {
  console.error("discovery count drift:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}
console.log(`discovery counts ok: paid=${paid} mcp=${mcp}`);
