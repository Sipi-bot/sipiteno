#!/usr/bin/env node
// Agent402 manifest size and consistency guard.
// Checks the deployed discovery documents. With --dist, checks dist/. Without arguments,
// generates the same documents from public/ into a temporary directory and checks those.
//  1. /.well-known/x402 and /openapi.json are valid JSON under 512 KiB (524288 bytes).
//  2. The compact manifest keeps the x402 manifest format and lists exactly the routes of the
//     full manifest (/.well-known/x402.json), with the same method and Base accepts amount,
//     and every accepts entry pays 0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2.
//  3. The full manifest is still served at /.well-known/x402.json and the full OpenAPI
//     document at /openapi-full.json; the slim /openapi.json lists the same paths and methods
//     and keeps x-payment-info price for every paid operation.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { generate } from '../scripts/gen-agent402-discovery.mjs';

const LIMIT = 512 * 1024;
const PAY_TO = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
function sourceOutput() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent402-discovery-'));
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.mkdirSync(path.join(tmp, '.well-known'), { recursive: true });
  const repo = fileURLToPath(new URL('..', import.meta.url));
  fs.copyFileSync(path.join(repo, 'public/.well-known/x402'), path.join(tmp, '.well-known/x402'));
  fs.copyFileSync(path.join(repo, 'public/openapi.json'), path.join(tmp, 'openapi.json'));
  generate(tmp);
  return tmp;
}
const dir = process.argv.includes('--dist') ? 'dist' : (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : sourceOutput());
let failures = 0;
const fail = (m) => { failures++; console.error('FAIL ' + m); };
const ok = (m) => console.log('ok   ' + m);

function load(rel) {
  const p = path.join(dir, rel);
  if (!fs.existsSync(p)) { fail(rel + ' missing in ' + dir); return null; }
  const text = fs.readFileSync(p, 'utf8');
  let doc = null;
  try { doc = JSON.parse(text); } catch (e) { fail(rel + ' is not valid JSON: ' + e.message); }
  return { text, doc, size: Buffer.byteLength(text) };
}

const compact = load('.well-known/x402');
const full = load('.well-known/x402.json');
const slim = load('openapi.json');
const fullOa = load('openapi-full.json');

if (compact) {
  if (compact.size < LIMIT) ok('.well-known/x402 is ' + compact.size + ' bytes (< ' + LIMIT + ')');
  else fail('.well-known/x402 is ' + compact.size + ' bytes, not under ' + LIMIT);
}
if (slim) {
  if (slim.size < LIMIT) ok('openapi.json is ' + slim.size + ' bytes (< ' + LIMIT + ')');
  else fail('openapi.json is ' + slim.size + ' bytes, not under ' + LIMIT);
}

if (compact?.doc && full?.doc) {
  const c = compact.doc, f = full.doc;
  if (c.x402Version === 2) ok('compact manifest x402Version 2'); else fail('compact manifest x402Version is ' + c.x402Version);
  if (!Array.isArray(c.resources) || c.resources.length === 0) fail('compact manifest has no resources array');
  if (!Array.isArray(f.resources) || !Array.isArray(f.services)) fail('.well-known/x402.json is not the full manifest (resources + services)');
  if (String(c.payTo).toLowerCase() !== PAY_TO.toLowerCase()) fail('compact manifest payTo is ' + c.payTo);
  const fullByUrl = new Map((f.resources || []).map((r) => [r.url, r]));
  const seen = new Set();
  let bad = 0;
  for (const r of c.resources || []) {
    const url = typeof r === 'string' ? r : r.url || r.resource;
    if (!url || !url.startsWith('https://sipiteno.com/')) { bad++; if (bad < 4) fail('compact entry not on sipiteno.com: ' + url); continue; }
    if (seen.has(url)) { bad++; if (bad < 4) fail('duplicate compact entry ' + url); }
    seen.add(url);
    const fr = fullByUrl.get(url);
    if (!fr) { bad++; if (bad < 4) fail('compact entry not in full manifest: ' + url); continue; }
    if (typeof r === 'object') {
      const fm = fr.method || (Array.isArray(fr.methods) ? fr.methods[0] : undefined);
      if (fm && r.method !== fm) { bad++; if (bad < 4) fail(url + ' method ' + r.method + ' != full ' + fm); }
      if (!Array.isArray(r.accepts) || r.accepts.length === 0) { bad++; if (bad < 4) fail(url + ' has no accepts'); continue; }
      const base = r.accepts.find((a) => a.network === 'eip155:8453');
      const fbase = (fr.accepts || []).find((a) => a.network === 'eip155:8453');
      if (!base || !fbase || String(base.amount) !== String(fbase.amount)) { bad++; if (bad < 4) fail(url + ' Base amount differs from full manifest'); }
      const nets = new Set(r.accepts.map((a) => a.network));
      for (const a of fr.accepts || []) if (!nets.has(a.network)) { bad++; if (bad < 4) fail(url + ' missing network ' + a.network); }
      for (const a of r.accepts) {
        if (String(a.payTo).toLowerCase() !== PAY_TO.toLowerCase()) { bad++; if (bad < 4) fail(url + ' accepts payTo ' + a.payTo); }
        if (!a.amount || !a.asset || !a.scheme) { bad++; if (bad < 4) fail(url + ' accepts missing amount/asset/scheme'); }
      }
    }
  }
  for (const url of fullByUrl.keys()) if (!seen.has(url)) { bad++; if (bad < 4) fail('full manifest route missing from compact: ' + url); }
  if (c.count !== undefined && c.count !== seen.size) fail('compact count ' + c.count + ' != ' + seen.size);
  if (bad === 0) ok('compact manifest lists the same ' + seen.size + ' routes, methods, networks and Base amounts as the full manifest, all payTo ' + PAY_TO);
}

if (slim?.doc && fullOa?.doc) {
  const s = slim.doc, f = fullOa.doc;
  if (s.openapi && f.openapi && s.openapi === f.openapi) ok('slim openapi version ' + s.openapi); else fail('slim openapi version differs');
  if (!s['x-full-openapi']) fail('slim openapi.json does not link the full document (x-full-openapi)');
  let bad = 0, ops = 0;
  const sp = s.paths || {}, fp = f.paths || {};
  for (const p of Object.keys(fp)) {
    if (!sp[p]) { bad++; if (bad < 4) fail('slim openapi missing path ' + p); continue; }
    for (const [m, op] of Object.entries(fp[p])) {
      if (!op || typeof op !== 'object' || m.startsWith('x-')) continue;
      ops++;
      const so = sp[p][m];
      if (!so) { bad++; if (bad < 4) fail('slim openapi missing ' + m + ' ' + p); continue; }
      const fprice = op['x-payment-info']?.price?.amount;
      if (fprice !== undefined && so['x-payment-info']?.price?.amount !== fprice) { bad++; if (bad < 4) fail('slim openapi price differs for ' + m + ' ' + p); }
    }
  }
  for (const p of Object.keys(sp)) if (!fp[p]) { bad++; if (bad < 4) fail('slim openapi has path not in full: ' + p); }
  if (bad === 0) ok('slim openapi.json lists the same ' + Object.keys(fp).length + ' paths / ' + ops + ' operations and prices as /openapi-full.json');
}

const retired = ['0xe30f'];
for (const d of [compact, full, slim, fullOa]) {
  if (d && d.text.toLowerCase().includes(retired[0])) fail('retired wallet present in a discovery document');
}

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('agent402 discovery guard: PASS (' + dir + ')');
