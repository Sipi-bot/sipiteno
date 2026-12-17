#!/usr/bin/env node
// Deep API quality audit: per-tool contract + cross-artifact consistency.
// Sources of truth: api/_lib/x402tools/*.mjs modules.
// Checks: slug/filename, price consistency, description contract, exampleQuery
// -> validate() ok, run(exampleQuery) === outputExample (determinism),
// schema/output match, registry entry, manifest entry, openapi path+params,
// both llms.txt lines, pSEO page, catalog entry, test file, MCP listing.
import { readdirSync, readFileSync, existsSync } from 'fs';
import { pathToFileURL } from 'url';
import path from 'path';

const H = process.cwd();
const DIR = path.resolve('api/_lib/x402tools');
const files = readdirSync(DIR).filter(f => f.endsWith('.mjs') && !f.endsWith('.test.mjs'));

// load reference artifacts
const mani = JSON.parse(readFileSync('public/.well-known/x402', 'utf8'));
const maniUrls = new Set(mani.resources.map(r => r.url.replace('https://sipiteno.com', '').split('?')[0]));
const oa = JSON.parse(readFileSync('public/openapi.json', 'utf8'));
const llmsRoot = readFileSync('llms.txt', 'utf8');
const llmsPub = readFileSync('public/llms.txt', 'utf8');
const llmsFull = readFileSync(existsSync('llms-full.txt') ? 'llms-full.txt' : 'public/llms-full.txt', 'utf8');
const catalog = readFileSync('public/x402-catalog.html', 'utf8');
const routerSrc = readFileSync('api/x402/[tool].mjs', 'utf8');
const { TOOLS: httpTools } = await import(pathToFileURL(path.resolve('api/x402/[tool].mjs')).href);

const testFiles = readdirSync('tests-x402').filter(f => f.endsWith('.mjs'));
const allTests = testFiles.map(f => readFileSync(path.join('tests-x402', f), 'utf8')).join('\n');

let fails = 0;
const fail = (msg) => { console.log(msg); fails++; };
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

for (const f of files) {
  const base = f.replace(/\.mjs$/, '');
  const mod = await import(pathToFileURL(path.join(DIR, f)).href);
  let tool = null, toolName = '';
  for (const [k, v] of Object.entries(mod)) {
    if (v && typeof v === 'object' && v.slug && (v.outputSchema || v.outputExample || v.run)) { tool = v; toolName = k; break; }
  }
  const HELPERS = new Set(['common.mjs','countries-snapshot.mjs','disposable-domains.mjs','net.mjs','ofac-evm.mjs','popular-packages.mjs','preview.mjs','mydata-aade-data.mjs']);
  if (!tool) {
    if (!HELPERS.has(f)) fail(`NO_TOOL ${f}: no tool-shaped export`);
    continue;
  }
  const slug = tool.slug;
  const apiPath = (tool.path || `/api/x402/${slug}`).replace(/^https:\/\/sipiteno\.com/, '');
  const CLOSED = ['x402-extract-vins','x402-extract-imeis','x402-extract-pluscodes','x402-extract-bloodtypes','x402-extract-shoesizes','x402-morse-code'];
  const isClosed = CLOSED.includes(base);

  // 1. slug matches filename
  if (base.startsWith('x402-') && slug !== base) fail(`SLUG ${f}: slug '${slug}' != filename '${base}'`);

  // 2. price consistency
  if (tool.priceAtomic !== undefined && tool.priceLabel) {
    const want = `$${(tool.priceAtomic / 1e6).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
    const lbl = tool.priceLabel;
    if (!lbl.includes((tool.priceAtomic / 1e6).toFixed(3)) && !lbl.includes((tool.priceAtomic / 1e6).toString()))
      fail(`PRICE ${f}: priceAtomic ${tool.priceAtomic} vs priceLabel '${lbl}'`);
    if (!(tool.description || '').includes(lbl.split(' ')[0]))
      fail(`DESC-PRICE ${f}: description missing price '${lbl.split(' ')[0]}'`);
  }

  // 3. description contract: length, mentions slug and preview
  const desc = tool.description || '';
  const limit = f.includes('xrpl') ? 450 : 500;
  if (desc.length > limit) fail(`DESC ${f}: ${desc.length} > ${limit}`);
  if (desc.length < 120) fail(`DESC-SHORT ${f}: ${desc.length} chars, want >=120 for agent discoverability`);
  if (slug.startsWith('x402-') && !desc.includes(slug)) fail(`DESC-SLUG ${f}: description missing slug`);

  // 4. exampleQuery -> validate + run determinism
  const exQ = tool.exampleQuery;
  if (!exQ || typeof exQ !== 'object')
    fail(`EXQ ${f}: missing exampleQuery`);
  else {
    const req = tool.required || [];
    for (const r of req) if (!(r in exQ)) fail(`EXQ-REQ ${f}: required '${r}' missing from exampleQuery`);
    for (const [k, v] of Object.entries(exQ)) if (typeof v !== 'string') fail(`EXQ-TYPE ${f}: exampleQuery.${k} not string`);
    if (typeof tool.validate === 'function') {
      const v = tool.validate(exQ);
      if (!v.ok) fail(`EXQ-VALIDATE ${f}: validate(exampleQuery) rejected: ${JSON.stringify(v).slice(0, 140)}`);
    }
    if (typeof tool.run === 'function') {
      // network tools are exempt from strict determinism (live data varies)
      const src = readFileSync(path.join(DIR, f), 'utf8');
      const isNetwork = (/fetchImpl|await fetch|\.fetch\(|fetch\(|https:\/\//.test(src) || /live data|from public/i.test(desc)) && !/Deterministic|deterministic math|Offline arithmetic/i.test(desc);
      const isMutating = /resend\.com|method:\s*["']POST["']|\.post\(/.test(src);
      const isNondeterministic = /Math\.random|crypto\.randomUUID|randomBytes|getRandomValues|Date\.now|new Date\(|performance\.now|node:dns|dnsPromises|\.lookup\(/.test(src);
      const strictExample = !isNetwork && !isNondeterministic;
      if (isMutating) { /* never live-call side-effecting tools from the auditor */ }
      else try {
        // production semantics: router calls run(validate(exQ).value)
        const prodInput = (typeof tool.validate === 'function' && tool.validate(exQ).ok) ? tool.validate(exQ).value : exQ;
        const out = await tool.run(prodInput, { fetch: globalThis.fetch });
        const res = (out && out.result && typeof out.result === 'object') ? out.result : out;
        if (strictExample && out && res && tool.outputExample && !deepEq(res, tool.outputExample))
          fail(`DETERMINISM ${f}: run(exampleQuery).result != outputExample`);
        if (JSON.stringify(res).includes('NaN') || JSON.stringify(res).includes('Infinity'))
          fail(`NAN ${f}: run(exampleQuery) output contains NaN/Infinity`);
        // 5. schema vs live output keys (network tools may fail upstream; an
        // empty/error result is a live-condition skip, not a contract breach)
        const props = (tool.outputSchema && tool.outputSchema.properties) || {};
        const keys = Object.keys(res || {});
        const runFailed = !out || keys.length === 0 || (out.error !== undefined && keys.length === 0);
        const enforceReq = !isNetwork || (!runFailed && (!out || out.error === undefined));
        for (const r of (tool.outputSchema && tool.outputSchema.required) || [])
          if (!keys.includes(r) && enforceReq) fail(`SCHEMA-REQ ${f}: required '${r}' absent from live run`);
        for (const k of keys)
          if (!(k in props) && Object.keys(props).length) fail(`SCHEMA-MISS ${f}: live output key '${k}' not in outputSchema`);
      } catch (e) {
        fail(`RUN ${f}: run(exampleQuery) threw: ${e.message}`);
      }
    }
  }

  // 6. registry entry
  if (!isClosed && !httpTools[slug]) fail(`REGISTRY ${f}: '${slug}' not in api/x402/[tool].mjs TOOLS`);
  if (!isClosed && !routerSrc.includes(`x402tools/${f}`)) fail(`REGISTRY-IMPORT ${f}: no import in router`);

  // 7. manifest (closed extractors are intentionally absent)
  if (!maniUrls.has(apiPath) && !isClosed) fail(`MANIFEST ${f}: ${apiPath} missing from public/.well-known/x402`);

  // 8. openapi: path exists, GET, required params covered
  const oaEntry = oa.paths && oa.paths[apiPath];
  if (!isClosed && (!oaEntry || !(oaEntry.get || oaEntry.post))) fail(`OPENAPI ${f}: ${apiPath} missing from public/openapi.json`);
  else {
    if (oaEntry && oaEntry.get) {
      const params = (oaEntry.get.parameters || []).map(pp => pp.name);
      for (const r of tool.required || []) if (!params.includes(r)) fail(`OPENAPI-PARAM ${f}: required '${r}' not in openapi parameters`);
    }
  }

  // 9. llms contract (16 Dec 2026 design): /llms.txt is a short (< 10 KB) agent
  // briefing that links /llms-full.txt; the full per-tool list lives in
  // llms-full.txt and public/llms-full.txt as x402-tools/<page> links.
  const tail = apiPath.replace(/^https:\/\/sipiteno\.com/, '');
  if (!isClosed) {
    if (!llmsFull.includes("/" + slug + "\"") && !llmsFull.includes(`/${slug})`) && !llmsFull.includes(`/x402-tools/${slug}`))
      fail(`LLMS ${f}: missing in llms-full.txt`);
    if (llmsRoot.length > 10240) fail(`LLMS ${f}: root llms.txt exceeds 10 KB short-briefing budget`);
    if (!llmsRoot.includes("/llms-full.txt")) fail(`LLMS ${f}: root llms.txt does not link /llms-full.txt`);
  }

  // 10. pSEO page
  const page = `public/x402-tools/${slug}/index.html`;
  if (!isClosed && !existsSync(page)) fail(`PAGE ${f}: ${page} missing`);

  // 11. catalog
  if (!isClosed && !catalog.includes(slug)) fail(`CATALOG ${f}: slug missing from public/x402-catalog.html`);

  // 12. test coverage: any test file references the slug or its base name
  const testHit = testFiles.some(tf => tf.includes(base)) || allTests.includes(slug) || allTests.includes(base);
  if (!testHit && !isClosed) fail(`TEST ${f}: no test file references '${base}'`);

  // 13. MCP listing (dynamic registry = router TOOLS; covered by REGISTRY, but verify exported server tools list)
  if (typeof tool.run !== 'function') fail(`RUN-FN ${f}: no run() export`);
}

// MCP consistency: count check between router TOOLS and modules with tools
const moduleToolSlugs = [];
for (const f of files) {
  const mod = await import(pathToFileURL(path.join(DIR, f)).href);
  for (const v of Object.values(mod)) {
    if (v && typeof v === 'object' && v.slug && (v.run || v.outputSchema)) { moduleToolSlugs.push(v.slug); break; }
  }
}
const routerSlugs = Object.keys(httpTools);
const CLOSED_SLUGS = new Set(['x402-extract-vins','x402-extract-imeis','x402-extract-pluscodes','x402-extract-bloodtypes','x402-extract-shoesizes','x402-morse-code']);
const missingInRouter = moduleToolSlugs.filter(s => !routerSlugs.includes(s) && !CLOSED_SLUGS.has(s));
if (missingInRouter.length) fail(`MCP-COUNT ${missingInRouter.length} module tools absent from router TOOLS: ${missingInRouter.slice(0, 10).join(',')}`);

console.log(`DEEP AUDIT FAILS: ${fails} across ${files.length} modules / ${routerSlugs.length} router tools`);
