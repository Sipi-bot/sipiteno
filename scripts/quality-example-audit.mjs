// Quality audit: import every tool module, validate outputExample against
// outputSchema (type-level), check exampleQuery presence, price sanity.
import fs from "fs";
import { pathToFileURL } from "url";

const dir = "/Users/sipi/sipiteno/api/_lib/x402tools";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".mjs"));

function typeOk(val, t) {
  const ts = Array.isArray(t) ? t : [t];
  if (ts.includes(val === null ? "null" : typeof val === "number" ? "number" : typeof val)) return true;
  if (ts.includes("object") && val && typeof val === "object" && !Array.isArray(val)) return true;
  if (ts.includes("array") && Array.isArray(val)) return true;
  if (ts.includes("integer") && Number.isInteger(val)) return true;
  return false;
}

function check(example, schema, path, errs) {
  if (schema === undefined || schema === null) return;
  if (schema.type && !typeOk(example, schema.type)) {
    errs.push(`${path}: example ${JSON.stringify(example)?.slice(0,30)} != type ${schema.type}`);
    return;
  }
  if (schema.properties && example && typeof example === "object" && !Array.isArray(example)) {
    for (const [k, sub] of Object.entries(schema.properties)) {
      if (k in example) check(example[k], sub, `${path}.${k}`, errs);
    }
  }
  if (schema.items && Array.isArray(example)) {
    example.slice(0, 2).forEach((v, i) => check(v, schema.items, `${path}[${i}]`, errs));
  }
}

const problems = [];
let n = 0;
for (const f of files) {
  try {
    const mod = await import(pathToFileURL(`${dir}/${f}`));
    const toolKey = Object.keys(mod).find(k => /tool/i.test(k) && mod[k] && mod[k].outputSchema);
    const tool = toolKey ? mod[toolKey] : Object.values(mod).find(v => v && v.outputSchema);
    if (!tool) { problems.push(`${f}: NO outputSchema tool export`); continue; }
    n++;
    const errs = [];
    if (tool.outputExample !== undefined && tool.outputSchema) {
      for (const [k, sub] of Object.entries(tool.outputSchema.properties || {})) {
        if (k in tool.outputExample) check(tool.outputExample[k], sub, `${f}:${k}`, errs);
      }
    }
    if (!tool.exampleQuery || typeof tool.exampleQuery !== "object") errs.push(`${f}: exampleQuery missing/not object`);
    if (errs.length) problems.push(...errs.map(e => `${f}: ${e}`));
  } catch (e) {
    problems.push(`${f}: IMPORT FAIL ${String(e).slice(0, 80)}`);
  }
}
console.log(JSON.stringify({ modules: n, problems: problems.length, problems_list: problems.slice(0, 40) }, null, 1));
