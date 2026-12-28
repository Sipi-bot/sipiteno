#!/usr/bin/env node
// Fill missing OpenAPI parameter and requestBody examples from each tool's
// exampleQuery (the same values already returned in 400 error bodies).
import fs from "node:fs";
import path from "node:path";
import { PAID } from "../api/mcp-x402.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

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

function coerceExample(example, schema) {
  const type = schema && schema.type;
  if (type === "integer" && typeof example === "string" && /^-?\d+$/.test(example)) return Number(example);
  if (type === "number" && typeof example === "string" && example.trim() !== "" && Number.isFinite(Number(example))) return Number(example);
  if (type === "boolean" && (example === "true" || example === "false")) return example === "true";
  return example;
}

function fillOperation(op, tool) {
  if (!op) return 0;
  let filled = 0;
  if (Array.isArray(op.parameters)) {
    for (const p of op.parameters) {
      p.schema = p.schema || { type: "string" };
      const rawExample = exampleForParam(tool, p.name, p);
      const example = rawExample === undefined ? undefined : coerceExample(rawExample, p.schema);
      if (p.example !== undefined) {
        const coerced = coerceExample(p.example, p.schema);
        if (coerced !== p.example) { p.example = coerced; filled++; }
      } else if (example !== undefined && example !== "") {
        p.example = example;
        filled++;
      }
      if (p.schema.example !== undefined) {
        const coerced = coerceExample(p.schema.example, p.schema);
        if (coerced !== p.schema.example) { p.schema.example = coerced; filled++; }
      } else if (example !== undefined && example !== "") {
        p.schema.example = example;
        filled++;
      }
    }
  }
  const rb = op.requestBody && op.requestBody.content && op.requestBody.content["application/json"];
  if (rb && tool.exampleQuery) {
    if (rb.example === undefined) {
      rb.example = tool.exampleQuery;
      filled++;
    }
    rb.schema = rb.schema || { type: "object" };
    if (rb.schema.example === undefined) {
      rb.schema.example = tool.exampleQuery;
      filled++;
    }
  }
  return filled;
}

function toolForPath(apiPath) {
  const paidPath = apiPath.endsWith("-preview") ? apiPath.slice(0, -"-preview".length) : apiPath;
  const hit = PAID.find((p) => (p.tool.path || `/api/x402/${p.slug}`) === paidPath);
  return hit ? hit.tool : null;
}

function fillFile(rel) {
  const file = path.join(ROOT, rel);
  const oa = JSON.parse(fs.readFileSync(file, "utf8"));
  let filled = 0;
  for (const [apiPath, methods] of Object.entries(oa.paths || {})) {
    const tool = toolForPath(apiPath);
    for (const [method, op] of Object.entries(methods)) {
      if (!op || typeof op !== "object" || method.startsWith("x-")) continue;
      filled += fillOperation(op, tool);
    }
  }
  fs.writeFileSync(file, JSON.stringify(oa, null, 2) + "\n");
  return { paths: Object.keys(oa.paths || {}).length, filled };
}

function writeIndex(rel, origin, openapiRel) {
  const oa = JSON.parse(fs.readFileSync(path.join(ROOT, openapiRel), "utf8"));
  const routes = [];
  for (const [apiPath, methods] of Object.entries(oa.paths || {})) {
    for (const [method, op] of Object.entries(methods)) {
      if (!op || typeof op !== "object" || method.startsWith("x-")) continue;
      const price = op["x-payment-info"] && op["x-payment-info"].price && op["x-payment-info"].price.amount;
      routes.push({
        path: apiPath,
        method: method.toUpperCase(),
        price_usdc: price != null ? String(price) : null,
        summary: op.summary || "",
      });
    }
  }
  const doc = {
    openapi: origin + "/openapi.json",
    count: routes.length,
    routes,
  };
  const out = path.join(ROOT, rel);
  fs.writeFileSync(out, JSON.stringify(doc) + "\n");
  return { count: routes.length, bytes: fs.statSync(out).size };
}

const main = fillFile("public/openapi.json");
const checks = fillFile("public/checks/openapi.json");
const index = writeIndex("public/openapi-index.json", "https://sipiteno.com", "public/openapi.json");
const checksIndex = writeIndex("public/checks/openapi-index.json", "https://checks.sipiteno.com", "public/checks/openapi.json");
console.log(JSON.stringify({ main, checks, index, checksIndex }));
