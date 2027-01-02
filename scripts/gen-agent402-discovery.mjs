#!/usr/bin/env node
// Agent402 (and other crawlers with a 512 KB document cap) cannot read the full
// /.well-known/x402 (~3.6 MB) or /openapi.json (~5.5 MB).
//
// For the deployed output only (dist/):
//   - the full manifest is kept at /.well-known/x402.json (already published, same content)
//   - /.well-known/x402 becomes a compact manifest: every paid route with url, method,
//     a short description (serviceName) and its accepts (scheme, network, amount, asset, payTo)
//   - the full OpenAPI document is copied to /openapi-full.json
//   - /openapi.json becomes a slim document: every path and method, operationId, summary,
//     x-payment-info (offers + price; protocols stay in the full document) and the 200/402 responses
// Source files under public/ stay full, so generators and source tests are unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const LIMIT = 512 * 1024; // 524288 bytes
export const TARGET = LIMIT; // keep headroom for catalog growth
export const PAY_TO = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
const ORIGIN = 'https://sipiteno.com';

const bytes = (s) => Buffer.byteLength(s);

export function isFullManifest(doc) {
  return Array.isArray(doc?.resources) && Array.isArray(doc?.services);
}

function slimAccept(a) {
  const out = {};
  for (const k of ['scheme', 'network', 'amount', 'asset', 'payTo']) if (a[k] !== undefined) out[k] = a[k];
  return out;
}

export function compactManifest(full) {
  if (!isFullManifest(full)) throw new Error('expected the full x402 manifest (resources + services)');
  const out = {
    x402Version: full.x402Version ?? 2,
    name: full.name,
    payTo: full.payTo,
    default_network: full.default_network,
    default_asset: full.default_asset,
    full_manifest: ORIGIN + '/.well-known/x402.json',
    openapi: ORIGIN + '/openapi.json',
    openapi_full: ORIGIN + '/openapi-full.json',
    count: full.resources.length,
    resources: full.resources.map((r) => {
      const e = { url: r.url, method: r.method || (Array.isArray(r.methods) ? r.methods[0] : 'GET') };
      if (r.serviceName) e.description = r.serviceName;
      e.accepts = (r.accepts || []).map(slimAccept);
      return e;
    }),
  };
  return JSON.stringify(out) + '\n';
}

function isFullOpenapi(doc) {
  return doc && doc.paths && !doc['x-full-openapi'];
}

export function slimOpenapi(full) {
  if (!isFullOpenapi(full)) throw new Error('expected the full OpenAPI document');
  const paths = {};
  for (const [p, item] of Object.entries(full.paths)) {
    paths[p] = {};
    for (const [method, op] of Object.entries(item)) {
      if (!op || typeof op !== 'object' || Array.isArray(op) || method.startsWith('x-')) {
        paths[p][method] = op;
        continue;
      }
      const s = {};
      if (op.operationId) s.operationId = op.operationId;
      if (op.summary) s.summary = op.summary;
      if (op['x-payment-info']) {
        const x = op['x-payment-info'];
        const slim = {};
        if (Array.isArray(x.offers)) {
          slim.offers = x.offers.map((o) => {
            const f = {};
            for (const k of ['intent', 'method', 'amount', 'currency']) if (o[k] !== undefined) f[k] = o[k];
            return f;
          });
        }
        if (x.price) slim.price = x.price;
        for (const k of Object.keys(x)) if (!(k in slim) && !['offers', 'price', 'protocols'].includes(k)) slim[k] = x[k];
        s['x-payment-info'] = slim;
      }
      const responses = {};
      for (const code of ['200', '402']) {
        if (op.responses?.[code]) responses[code] = { description: op.responses[code].description || (code === '402' ? 'Payment Required' : 'OK') };
      }
      if (!responses['200']) responses['200'] = { description: 'OK' };
      s.responses = responses;
      paths[p][method] = s;
    }
  }
  const info = { title: full.info?.title, version: full.info?.version };
  if (full.info?.description) info.description = full.info.description;
  return JSON.stringify({
    openapi: full.openapi,
    info,
    servers: full.servers,
    'x-full-openapi': ORIGIN + '/openapi-full.json',
    ...(full['x-service-info'] ? { 'x-service-info': full['x-service-info'] } : {}),
    paths,
    ...(full.components ? { components: full.components } : {}),
  }) + '\n';
}

export function generate(dir) {
  const wk = path.join(dir, '.well-known', 'x402');
  const wkFull = path.join(dir, '.well-known', 'x402.json');
  const oa = path.join(dir, 'openapi.json');
  const oaFull = path.join(dir, 'openapi-full.json');
  const result = {};

  const current = JSON.parse(fs.readFileSync(wk, 'utf8'));
  let fullManifestText;
  if (isFullManifest(current)) {
    fullManifestText = fs.readFileSync(wk, 'utf8');
    fs.writeFileSync(wkFull, fullManifestText);
  } else {
    fullManifestText = fs.readFileSync(wkFull, 'utf8'); // already compacted; rebuild from the full copy
  }
  const compact = compactManifest(JSON.parse(fullManifestText));
  if (bytes(compact) > TARGET) throw new Error('compact x402 manifest is ' + bytes(compact) + ' bytes, over target ' + TARGET);
  fs.writeFileSync(wk, compact);
  result.manifest = { before: bytes(fullManifestText), after: bytes(compact) };

  const currentOa = JSON.parse(fs.readFileSync(oa, 'utf8'));
  let fullOaText;
  if (isFullOpenapi(currentOa)) {
    fullOaText = fs.readFileSync(oa, 'utf8');
    fs.writeFileSync(oaFull, fullOaText);
  } else {
    fullOaText = fs.readFileSync(oaFull, 'utf8');
  }
  const slim = slimOpenapi(JSON.parse(fullOaText));
  if (bytes(slim) > TARGET) throw new Error('slim openapi.json is ' + bytes(slim) + ' bytes, over target ' + TARGET);
  fs.writeFileSync(oa, slim);
  result.openapi = { before: bytes(fullOaText), after: bytes(slim) };
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const dir = args.includes('--dist') ? 'dist' : (args.find((a) => !a.startsWith('--')) || 'dist');
  const r = generate(dir);
  console.log('agent402 discovery (' + dir + '): /.well-known/x402 ' + r.manifest.before + ' -> ' + r.manifest.after + ' bytes; /openapi.json ' + r.openapi.before + ' -> ' + r.openapi.after + ' bytes');
}
