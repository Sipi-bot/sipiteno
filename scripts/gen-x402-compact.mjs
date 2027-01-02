#!/usr/bin/env node
// Compact discovery index for validators that read only the first 64 KiB.
// The full multi-network manifest remains at /.well-known/x402.json.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const LIMIT = 64 * 1024;

export function compactManifest(d) {
  if (!Array.isArray(d.resources)) throw new Error('x402 manifest has no resources');
  const paths = d.resources.map((r) => r.path || new URL(r.url).pathname);
  const out = {
    name: d.name,
    x402Version: d.x402Version,
    payTo: d.payTo,
    default_network: d.default_network,
    default_asset: d.default_asset,
    accepts: d.accepts,
    repository: d.repository,
    full_manifest: 'https://sipiteno.com/.well-known/x402.json',
    openapi: d.openapi,
    count: paths.length,
    resources: paths,
  };
  if (d.repository?.startsWith('github.com/')) out.repository = 'https://' + d.repository;
  const text = JSON.stringify(out) + String.fromCharCode(10);
  if (Buffer.byteLength(text) > LIMIT) {
    // Keep future growth bounded; the full manifest still contains every route.
    out.truncated = true;
    out.resources = [...paths];
    while (Buffer.byteLength(JSON.stringify(out)) + 1 > LIMIT) out.resources.pop();
    return JSON.stringify(out) + String.fromCharCode(10);
  }
  return text;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const base = args.includes('--dist') ? 'dist' : 'public';
  const d = JSON.parse(fs.readFileSync(base + '/.well-known/x402', 'utf8'));
  const text = compactManifest(d);
  fs.writeFileSync(base + '/x402-compact.json', text);
  console.log('x402 compact manifest: ' + d.resources.length + ' resources, ' + Buffer.byteLength(text) + ' bytes -> ' + base);
}
