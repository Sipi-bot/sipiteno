#!/usr/bin/env node
// Agent402 manifest size and consistency guard.
// Checks the deployed discovery documents. With --dist, checks dist/. Without arguments,
// generates the same documents from public/ into a temporary directory and checks those.
//  1. /.well-known/x402 is valid JSON and at most 460 KB, including when all networks are enabled.
//  2. The compact manifest lists exactly the routes of the full manifest (/.well-known/x402.json),
//     with the same method and one Base USDC accepts entry, and every accepts entry pays
//     0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2.
//  3. The full manifest is still served at /.well-known/x402.json and linked from the compact one.
//  4. /openapi.json is the full OpenAPI document, unchanged from public/openapi.json.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { generate, compactManifest, TARGET } from '../scripts/gen-agent402-discovery.mjs';
import { compactManifest as pathsOnlyManifest, LIMIT as PATHS_ONLY_LIMIT } from '../scripts/gen-x402-compact.mjs';

const LIMIT = 512 * 1024;
const PAY_TO = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
const FULL_URL = 'https://sipiteno.com/.well-known/x402.json';
const repo = fileURLToPath(new URL('..', import.meta.url));

function tempOutput() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent402-discovery-'));
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.mkdirSync(path.join(tmp, '.well-known'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'public/.well-known/x402'), path.join(tmp, '.well-known/x402'));
  fs.copyFileSync(path.join(repo, 'public/openapi.json'), path.join(tmp, 'openapi.json'));
  return tmp;
}
function sourceOutput() {
  const tmp = tempOutput();
  generate(tmp);
  return tmp;
}
const dir = process.argv.includes('--dist') ? path.resolve('dist') : (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : sourceOutput());
let failures = 0;
const fail = (m) => { failures++; console.error('FAIL ' + m); };
const ok = (m) => console.log('ok   ' + m);
const check = (cond, good, bad) => (cond ? ok(good) : fail(bad));

function load(rel) {
  const p = path.join(dir, rel);
  if (!fs.existsSync(p)) { fail(rel + ' missing in ' + dir); return null; }
  const text = fs.readFileSync(p, 'utf8');
  let doc = null;
  try { doc = JSON.parse(text); } catch (e) { fail(rel + ' is not valid JSON: ' + e.message); }
  return { text, doc, size: Buffer.byteLength(text) };
}

// Run the real build generator in a separate directory so the repository is not modified.
// The Celo value is a dummy flag; no real credentials are used.
function syncManifest(celo) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent402-networks-'));
  try {
    fs.mkdirSync(path.join(tmp, 'public/.well-known'), { recursive: true });
    fs.copyFileSync(path.join(repo, 'public/.well-known/x402'), path.join(tmp, 'public/.well-known/x402'));
    const env = { PATH: process.env.PATH, SIPI_X402_PAY_TO_WALLET: PAY_TO };
    if (celo) env.X402_CELO_API_KEY = 'test-key';
    const r = spawnSync(process.execPath, [path.join(repo, 'scripts/sync-well-known-paid.mjs')], {
      cwd: tmp, env, encoding: 'utf8', timeout: 120000,
    });
    if (r.status !== 0) throw new Error('sync-well-known-paid failed: ' + (r.stderr || r.error || r.status));
    return fs.readFileSync(path.join(tmp, 'public/.well-known/x402'), 'utf8');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const compact = load('.well-known/x402');
const full = load('.well-known/x402.json');
const oa = load('openapi.json');

if (compact) {
  check(compact.size <= TARGET && compact.size < LIMIT,
    '.well-known/x402 is ' + compact.size + ' bytes (<= ' + TARGET + ')',
    '.well-known/x402 is ' + compact.size + ' bytes, over ' + TARGET);
}

if (compact?.doc && full?.doc) {
  const c = compact.doc, f = full.doc;
  check(c.x402Version === 2, 'compact manifest x402Version 2', 'compact manifest x402Version is ' + c.x402Version);
  if (!Array.isArray(c.resources) || c.resources.length === 0) fail('compact manifest has no resources array');
  if (!Array.isArray(f.resources) || !Array.isArray(f.services)) fail('.well-known/x402.json is not the full manifest (resources + services)');
  if (String(c.payTo).toLowerCase() !== PAY_TO.toLowerCase()) fail('compact manifest payTo is ' + c.payTo);
  check(typeof c.instructions === 'string' && c.instructions.includes(FULL_URL) && c.full_manifest === FULL_URL,
    'compact manifest instructions link the full manifest', 'compact manifest does not link the full manifest in instructions');

  const vercel = JSON.parse(fs.readFileSync(path.join(repo, 'vercel.json'), 'utf8'));
  const link = (vercel.headers || [])
    .filter((h) => h.source === '/.well-known/x402' && !h.has?.some((x) => x.type === 'host' && x.value === 'checks.sipiteno.com'))
    .flatMap((h) => h.headers || [])
    .find((h) => h.key.toLowerCase() === 'link');
  check(link?.value === '<' + FULL_URL + '>; rel="related"',
    '/.well-known/x402 has a Link header to the full manifest', 'missing or wrong Link header for /.well-known/x402');

  const fullByUrl = new Map((f.resources || []).map((r) => [r.url, r]));
  const seen = new Set();
  let bad = 0;
  const problem = (m) => { bad++; if (bad < 4) fail(m); };
  for (const r of c.resources || []) {
    const url = typeof r === 'string' ? r : r.url || r.resource;
    if (!url || !url.startsWith('https://sipiteno.com/')) { problem('compact entry not on sipiteno.com: ' + url); continue; }
    if (seen.has(url)) problem('duplicate compact entry ' + url);
    seen.add(url);
    const fr = fullByUrl.get(url);
    if (!fr) { problem('compact entry not in full manifest: ' + url); continue; }
    const fm = fr.method || (Array.isArray(fr.methods) ? fr.methods[0] : undefined);
    if (fm && r.method !== fm) problem(url + ' method ' + r.method + ' != full ' + fm);
    if (!Array.isArray(r.accepts) || r.accepts.length !== 1) { problem(url + ' must have exactly one Base accepts entry'); continue; }
    const a = r.accepts[0];
    const fbase = (fr.accepts || []).find((x) => x.network === 'eip155:8453');
    const expected = fbase && Object.fromEntries(
      ['scheme', 'network', 'amount', 'asset', 'payTo', 'maxTimeoutSeconds', 'extra']
        .filter((k) => fbase[k] !== undefined).map((k) => [k, fbase[k]]));
    if (a.network !== 'eip155:8453' || !expected || !isDeepStrictEqual(a, expected)) problem(url + ' accepts differs from the full manifest Base entry');
    if (String(a.payTo).toLowerCase() !== PAY_TO.toLowerCase()) problem(url + ' accepts payTo ' + a.payTo);
    if (!a.amount || !a.asset || !a.scheme) problem(url + ' accepts missing amount/asset/scheme');
  }
  for (const url of fullByUrl.keys()) if (!seen.has(url)) problem('full manifest route missing from compact: ' + url);
  if (c.count !== undefined && c.count !== seen.size) fail('compact count ' + c.count + ' != ' + seen.size);
  if (bad === 0) ok('compact manifest lists the same ' + seen.size + ' routes and methods as the full manifest, one Base accepts entry each, all payTo ' + PAY_TO);
}

// Production enables Celo in addition to Base and BSC. Rebuild the full manifest with all
// of them and check the compact result, regardless of the environment of this test run.
let simulated = [];
try {
  const allText = syncManifest(true);
  const twoText = syncManifest(false);
  const all = JSON.parse(allText);
  const two = JSON.parse(twoText);
  const networks = [...new Set(all.resources.flatMap((r) => (r.accepts || []).map((a) => a.network)))].sort();
  const expectedNetworks = ['eip155:42220', 'eip155:56', 'eip155:8453'];
  check(expectedNetworks.every((n) => all.resources.every((r) => (r.accepts || []).some((a) => a.network === n))),
    'all-networks manifest contains ' + networks.join(', ') + ' for every route',
    'all-networks manifest is missing a network; got ' + networks.join(', '));

  const tmp = tempOutput();
  fs.writeFileSync(path.join(tmp, '.well-known/x402'), allText);
  generate(tmp);
  const text = fs.readFileSync(path.join(tmp, '.well-known/x402'), 'utf8');
  const size = Buffer.byteLength(text);
  check(size <= TARGET,
    'compact manifest with all networks enabled is ' + size + ' bytes (<= ' + TARGET + '; full ' + Buffer.byteLength(allText) + ')',
    'compact manifest with all networks enabled is ' + size + ' bytes, over ' + TARGET);
  check(fs.readFileSync(path.join(tmp, '.well-known/x402.json'), 'utf8') === allText,
    'full multi-network manifest preserved unchanged', 'full multi-network manifest changed');
  check(fs.readFileSync(path.join(tmp, 'openapi.json')).equals(fs.readFileSync(path.join(repo, 'public/openapi.json'))),
    'discovery generation leaves /openapi.json byte-identical', 'discovery generation changed /openapi.json');
  check(text === compactManifest(two),
    'compact manifest is independent of enabled networks', 'compact manifest changes with enabled networks');

  // An additional future rail must not change the compact manifest either.
  const extra = JSON.parse(allText);
  for (const r of extra.resources) {
    const base = r.accepts.find((a) => a.network === 'eip155:8453');
    r.accepts.unshift({ ...base, network: 'eip155:999999' });
  }
  check(compactManifest(extra) === text,
    'an additional network does not change the compact manifest', 'an additional network changed the compact manifest');

  simulated = [allText, text];
} catch (e) {
  fail('all-networks check: ' + e.message);
}

// Other discovery documents must point to the full multi-network manifest too.
function checkPathsOnly(label, text) {
  let d = null;
  try { d = JSON.parse(text); } catch { fail(label + ' is not valid JSON'); return; }
  check(d.full_manifest === FULL_URL && Buffer.byteLength(text) <= PATHS_ONLY_LIMIT,
    label + ' links the full multi-network manifest and fits in 64 KiB',
    label + ' full_manifest is ' + d.full_manifest + ' (' + Buffer.byteLength(text) + ' bytes), expected ' + FULL_URL + ' within 64 KiB');
}
function checkLlms(label, file) {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const lines = text.split(/\r?\n/);
  const fullLine = lines.find((l) => l.includes(FULL_URL) && /full multi-network x402 manifest/i.test(l));
  const baseLine = lines.find((l) => /^- x402 manifest: https:\/\/sipiteno\.com\/\.well-known\/x402 \(/.test(l));
  check(Boolean(fullLine && baseLine),
    label + ' names both the compact manifest and the full multi-network manifest',
    label + ' must name ' + FULL_URL + ' as the full multi-network x402 manifest');
}
if (full?.doc) {
  const generated = pathsOnlyManifest(full.doc);
  checkPathsOnly('generated /x402-compact.json', generated);
  checkPathsOnly('public/x402-compact.json', fs.readFileSync(path.join(repo, 'public/x402-compact.json'), 'utf8'));
  if (process.argv[2]) {
    const legacy = load('x402-compact.json');
    if (legacy) checkPathsOnly(path.join(dir, 'x402-compact.json'), legacy.text);
  }

  // Generate llms.txt in a temporary directory so the repository is not modified.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent402-llms-'));
  try {
    fs.mkdirSync(path.join(tmp, 'public'));
    const run = spawnSync(process.execPath, [path.join(repo, 'scripts/gen-llms-short.mjs')], {
      cwd: tmp,
      env: { PATH: process.env.PATH, SIPI_X402_PAY_TO_WALLET: PAY_TO },
      encoding: 'utf8', timeout: 120000,
    });
    if (run.status !== 0) fail('gen-llms-short failed: ' + (run.stderr || run.error || run.status));
    else {
      checkLlms('generated llms.txt', path.join(tmp, 'llms.txt'));
      checkLlms('generated public/llms.txt', path.join(tmp, 'public/llms.txt'));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (process.argv[2]) checkLlms(path.join(dir, 'llms.txt'), path.join(dir, 'llms.txt'));
  else {
    checkLlms('llms.txt', path.join(repo, 'llms.txt'));
    checkLlms('public/llms.txt', path.join(repo, 'public/llms.txt'));
  }
}

if (oa?.doc) {
  const source = fs.readFileSync(path.join(repo, 'public/openapi.json'));
  check(fs.readFileSync(path.join(dir, 'openapi.json')).equals(source),
    'openapi.json is the full document, byte-identical to public/openapi.json (' + oa.size + ' bytes)',
    'openapi.json differs from the full public/openapi.json');
  const ops = Object.values(oa.doc.paths || {}).flatMap((item) =>
    item && typeof item === 'object' ? Object.entries(item).filter(([m, op]) => !m.startsWith('x-') && op && typeof op === 'object').map(([, op]) => op) : []);
  const hasProtocols = ops.some((op) => op['x-payment-info']?.protocols || (op['x-payment-info']?.offers || []).some((o) => o.protocols));
  const hasParameters = ops.some((op) => Array.isArray(op.parameters) && op.parameters.length > 0);
  const hasSecurity = Boolean(oa.doc.security || oa.doc.components?.securitySchemes || ops.some((op) => op.security));
  check(!oa.doc['x-full-openapi'] && hasProtocols && hasParameters && hasSecurity,
    'openapi.json keeps protocols, parameters and security',
    'openapi.json is missing protocols, parameters or security: ' + JSON.stringify({ hasProtocols, hasParameters, hasSecurity }));
  check(!fs.existsSync(path.join(dir, 'openapi-full.json')) && !oa.doc['x-full-openapi'] && !compact?.doc?.openapi_full,
    'no alternate OpenAPI document is generated', 'alternate OpenAPI document or link remains');
}

for (const text of [compact?.text, full?.text, oa?.text, ...simulated]) {
  if (text && text.toLowerCase().includes('0xe30f')) fail('retired wallet present in a discovery document');
}

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('agent402 discovery guard: PASS (' + dir + ')');
