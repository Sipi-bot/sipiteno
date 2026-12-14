#!/usr/bin/env node
// API quality audit: for each tool module check description limits and
// that every required output-schema prop exists in the output example
// with a matching (or nullable-compatible) type.
import { readdirSync, statSync } from 'fs';
import { pathToFileURL } from 'url';
import path from 'path';

const DIR = path.resolve('api/_lib/x402tools');
const files = readdirSync(DIR).filter(f => f.endsWith('.mjs') && !f.endsWith('.test.mjs'));

const typeOk = (val, t, nullable) => {
  if (val === null || val === undefined) return nullable || t.includes('null');
  const ts = Array.isArray(t) ? t : [t];
  return ts.some(tt => {
    if (tt === 'null') return val === null;
    if (tt === 'string') return typeof val === 'string';
    if (tt === 'number') return typeof val === 'number';
    if (tt === 'boolean') return typeof val === 'boolean';
    if (tt === 'object') return typeof val === 'object' && !Array.isArray(val);
    if (tt === 'array') return Array.isArray(val);
    return true;
  });
};

let fails = 0;
for (const f of files) {
  const mod = await import(pathToFileURL(path.join(DIR, f)).href);
  // find the tool definition export (shape: { slug, outputSchema, outputExample, ... })
  let tool = null, toolName = '';
  for (const [k, v] of Object.entries(mod)) {
    if (v && typeof v === 'object' && v.slug && (v.outputSchema || v.outputExample)) { tool = v; toolName = k; break; }
  }
  if (!tool) continue;
  const limit = f.includes('xrpl') ? 450 : 500;
  const dl = (tool.description || '').length;
  if (dl > limit) { console.log(`DESC ${f} (${toolName}): ${dl} > ${limit}`); fails++; }

  const os = tool.outputSchema || {};
  const props = os.properties || {};
  const req = os.required || [];
  const ex = tool.outputExample;
  if (!ex || typeof ex !== 'object') { console.log(`EXAMPLE ${f} (${toolName}): missing output example`); fails++; continue; }
  for (const r of req) {
    if (!(r in ex)) { console.log(`REQ ${f} (${toolName}): required '${r}' missing from example`); fails++; continue; }
  }
  for (const [k, spec] of Object.entries(props)) {
    if (!(k in ex)) continue; // extra props in schema, fine
    const t = spec && (spec.type || (spec.anyOf && spec.anyOf.map(a => a.type)) || spec.$ref);
    if (t && !typeOk(ex[k], t, !!(spec.nullable) || (Array.isArray(t) && t.includes('null')) || (spec.anyOf && spec.anyOf.some(a => a.type === 'null')))) {
      console.log(`TYPE ${f} (${toolName}): '${k}' example=${JSON.stringify(ex[k])} not ${JSON.stringify(t)}`);
      fails++;
    }
  }
}
console.log(`AUDIT FAILS: ${fails} across ${files.length} files`);
