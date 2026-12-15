#!/usr/bin/env node
// Refresh an existing openapi path entry from the current tool definition.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const H = "/Users/sipi/sipiteno";
const m = await import(pathToFileURL(H + "/api/_lib/x402tools/x402-price-benchmark.mjs").href);
const t = m.priceBenchmarkTool;
const p = H + "/public/openapi.json";
const oa = JSON.parse(fs.readFileSync(p, "utf8"));
const get = oa.paths[t.path].get || oa.paths[t.path];
get.parameters = Object.entries(t.params).map(([name, def]) => ({
  name,
  in: "query",
  required: (t.required || []).includes(name),
  schema: { type: "string" },
  description: def.description,
}));
fs.writeFileSync(p, JSON.stringify(oa, null, 2) + "\n");
console.log("openapi refreshed:", t.path, "params:", get.parameters.map(x => x.name + (x.required ? "*" : "")).join(","));
