#!/usr/bin/env node
// Agent402 (and other crawlers with a 512 KB document cap) cannot read the full
// /.well-known/x402 (~3.6 MB). Agent402 reads /.well-known/x402 before /openapi.json.
//
// For the deployed output only (dist/):
//   - the full multi-network manifest is kept at /.well-known/x402.json
//   - /.well-known/x402 becomes a compact manifest: every paid route with url, method,
//     a short description (serviceName) and one accepts entry for the primary rail,
//     Base USDC (eip155:8453). Its size does not depend on which other networks are enabled.
//   - /openapi.json is left untouched: x402scan, Bazaar and MPPScan need the full document
//     with protocols, parameters and security.
// Source files under public/ stay full, so generators and source tests are unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const LIMIT = 512 * 1024; // 524288 bytes
export const TARGET = 460000; // 460 KB: leaves more than 60 KB of headroom
export const PAY_TO = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
export const BASE_NETWORK = 'eip155:8453';
export const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const ORIGIN = 'https://sipiteno.com';

const bytes = (s) => Buffer.byteLength(s);

export function isFullManifest(doc) {
  return Array.isArray(doc?.resources) && Array.isArray(doc?.services);
}

export function primaryAccept(r) {
  return (r.accepts || []).find((a) =>
    a.network === BASE_NETWORK && String(a.asset).toLowerCase() === BASE_USDC.toLowerCase());
}

function baseAccept(r) {
  const a = primaryAccept(r);
  if (!a) throw new Error('no Base USDC accepts entry for ' + r.url);
  const out = {};
  for (const k of ['scheme', 'network', 'amount', 'asset', 'payTo', 'maxTimeoutSeconds', 'extra']) {
    if (a[k] !== undefined) out[k] = a[k];
  }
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
    // x402scan documents the optional "instructions" field for additional guidance.
    instructions: 'This compact manifest lists every paid route on the primary rail, Base USDC (eip155:8453). '
      + 'Full manifest with all payment networks: ' + ORIGIN + '/.well-known/x402.json',
    full_manifest: ORIGIN + '/.well-known/x402.json',
    openapi: ORIGIN + '/openapi.json',
    count: full.resources.length,
    resources: full.resources.map((r) => {
      const e = { url: r.url, method: r.method || (Array.isArray(r.methods) ? r.methods[0] : 'GET') };
      if (r.serviceName) e.description = r.serviceName;
      e.accepts = [baseAccept(r)];
      return e;
    }),
  };
  return JSON.stringify(out) + '\n';
}

export function generate(dir) {
  const wk = path.join(dir, '.well-known', 'x402');
  const wkFull = path.join(dir, '.well-known', 'x402.json');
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
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const dir = args.includes('--dist') ? 'dist' : (args.find((a) => !a.startsWith('--')) || 'dist');
  const r = generate(dir);
  console.log('agent402 discovery (' + dir + '): /.well-known/x402 ' + r.manifest.before + ' -> ' + r.manifest.after + ' bytes; /openapi.json unchanged');
}
