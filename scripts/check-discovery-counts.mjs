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
// Count distinct paid paths present. A substring "-preview" filter would
// wrongly exclude paid tools with preview in their own name, e.g.
// subject-line-length-preview and lookup-join-preview-calculator.
const paidPaths = new Set(PAID.map((p) => p.tool.path || `/api/x402/${p.slug}`));
function countPaid(items, seen = new Set()) {
  for (const it of items || []) {
    if (it.item) countPaid(it.item, seen);
    else if (it.request) {
      const raw = typeof it.request.url === "string" ? it.request.url : (it.request.url && it.request.url.raw) || "";
      const path = String(raw).replace("https://sipiteno.com", "");
      if (paidPaths.has(path)) seen.add(path);
    }
  }
  return seen.size;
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

for (const p of PAID) {
  if (p.method !== "POST") continue;
  const path = p.tool.path;
  const methods = oa.paths[path] || {};
  if (!methods.post) errors.push(`openapi ${path} missing POST`);
  const svc = ((readJson("public/.well-known/x402").services) || []).find((s) => String(s.endpoint || "").endsWith(path));
  if (svc && String(svc.method).toUpperCase() !== "POST") errors.push(`well-known service ${path} method ${svc.method} != POST`);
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
  for (const e of errors) {
    console.error(" -", e);
    console.error(`::error::discovery count drift: ${e}`);
  }
  process.exit(1);
}
console.log(`discovery counts ok: paid=${paid} mcp=${mcp}`);
