#!/usr/bin/env node
/**
 * Generates per-tool pSEO pages: public/x402-tools/<slug>/index.html
 * Data source: public/.well-known/x402 (registry) + public/openapi.json.
 * Content rule: restate registry fields verbatim or in plain words that add
 * no new facts. Titles <=60 chars, meta descriptions <=155 (asserted).
 * Served at /x402-tools/<slug> (clean URL via vercel cleanUrls), canonical bare.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { toolFacts } from './seo-facts.mjs';

// SEO fix (d), 16 Dec 2026: titles and H1 use the registry service name (short, complete)
// instead of a description sentence cut at 50/60 chars. Price comes from priceAtomic.
const FACTS = toolFacts();
const BY_PATH = new Map(FACTS.tools.map(t => [t.path, t]));
const DANGLING = new Set(['a','an','the','or','and','of','to','for','from','in','on','at','by','with','before','after','is','are','it','its','that','as','into','your','one','any','no','per','vs','be','this','than','if','when','which','who','what','how','can','not','up','out','off','over','under','about','each','every','more','most','so','but','nor','via','you','they','their','our','was','were','has','have','will','would','should','do','does','between','without','while','until','because']);
function cleanCut(s, cap) {
  s = String(s).trim();
  if (s.length <= cap) return s.replace(/[\s,;:\-]+$/, '');
  let cut = s.slice(0, cap + 1).replace(/\s+\S*$/, '');
  let words = cut.split(/\s+/);
  while (words.length > 1 && (DANGLING.has(words[words.length - 1].toLowerCase().replace(/[^a-z]/g, '')) || /[,;:(\-]$/.test(words[words.length - 1]))) words.pop();
  cut = words.join(' ').replace(/[\s,;:\-]+$/, '');
  if ((cut.match(/\(/g) || []).length > (cut.match(/\)/g) || []).length) cut = cut.slice(0, cut.lastIndexOf('(')).trim();
  return cut;
}
function registryTool(r) {
  const path = r.url.replace('https://sipiteno.com', '');
  return BY_PATH.get(path) || null;
}
function toolName(r) {
  const t = registryTool(r);
  if (t) return cleanCut(t.name, 60);
  return cleanCut(plainName(r.description), 50);
}
function toolPrice(r) {
  const t = registryTool(r);
  if (t) return t.price.replace(/^\$/, '');
  return priceOf(r.description);
}
function makeTitle(nm, free, price) {
  const tail = free ? 'free' : '$' + price + ' per call';
  // QA 16 Dec 2026: every tool title keeps the "| Sipiteno" brand suffix; shorten the name instead.
  for (const suffix of [` API, ${tail} | Sipiteno`, `, ${tail} | Sipiteno`]) {
    const budget = 60 - suffix.length;
    if (nm.length <= budget) return nm + suffix;
  }
  const suffix = `, ${tail} | Sipiteno`;
  return cleanCut(nm, 60 - suffix.length) + suffix;
}

const H = process.cwd();
const mani = JSON.parse(readFileSync(join(H, 'public/.well-known/x402'), 'utf8'));
const oa = JSON.parse(readFileSync(join(H, 'public/openapi.json'), 'utf8'));

const resources = mani.resources.filter(r => {
  const slug = pageSlug(r.url);
  return slug !== null && !slug.endsWith('-preview') && slug.length > 0;
});

// Page slug. Most resources live at /api/x402/<slug>. The paid catalog routes outside that
// prefix (/api/x402-store-check) get a slug from the last path segment; URLs that are not
// under https://sipiteno.com/api/ are skipped. Previously the full URL became the directory
// name, which created public/x402-tools/https:/... pages that leaked into llms-full and the sitemap.
function pageSlug(u) {
  const base = 'https://sipiteno.com/api/x402/';
  if (u.startsWith(base)) return u.slice(base.length);
  if (!u.startsWith('https://sipiteno.com/api/')) return null;
  const last = u.split('/').filter(Boolean).pop() || '';
  return last && !last.includes(':') ? last : null;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const trunc = (s, cap) => s.length <= cap ? s : s.slice(0, cap - 1).replace(/\s+\S*$/, '') + '…';

function plainName(desc) {
  const m = desc.match(/^([a-z0-9 ][^:]{3,60}):/);
  if (m) return m[1];
  let s = desc.split(/[.!?]/)[0];
  s = s.replace(/^Use when you need to /i, '').replace(/^Use when /i, '');
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (s.length > 50) s = s.slice(0, 50).replace(/\s+\S*$/, '');
  return s;
}
function bodyText(desc) {
  const m = desc.match(/^[^:]+:\s*(.+)$/s);
  return m ? m[1] : desc;
}
function priceOf(desc) {
  const m = desc.match(/\$([0-9.]+)(?:\s*USDC)?(?:\s*(?:\/call|per call))?/);
  return m ? m[1] : '0';
}
const isFree = (price) => price === '0';
function paramsOf(url) {
  const path = '/' + url.replace('https://sipiteno.com/', '');
  const op = oa.paths[path] && Object.values(oa.paths[path])[0];
  if (!op || !op.parameters) return [];
  return op.parameters.map(p => ({ name: p.name, required: p.required, desc: (p.description || '').split('.')[0] }));
}
function related(cat, slug) {
  const pool = mani.resources.filter(r => r.url !== `https://sipiteno.com/api/x402/${slug}`
    && !r.url.endsWith('-preview') && r.url.includes('/api/x402/x402-')
    && (r.category === cat));
  const list = pool.length >= 8 ? pool : mani.resources.filter(r => pageSlug(r.url) !== null && !r.url.endsWith('-preview') && r.url.includes('/api/x402/x402-') && r.url !== `https://sipiteno.com/api/x402/${slug}`);
  return list.slice(0, 8);
}

let written = 0, over = 0;
for (const r of resources) {
  const slug = pageSlug(r.url);
  const nm = toolName(r);
  const body = bodyText(r.description).trim();
  const price = toolPrice(r);
  const free = isFree(price);
  const url = `https://sipiteno.com/x402-tools/${slug}`;
  const title = makeTitle(nm, free, price);
  const meta = trunc(`${nm}: ${free ? 'free agent API' : 'pay-per-call x402 API'} on Base. No API key, no account.${free ? '' : ' Free preview endpoint, charged:false, then pay $' + price + ' USDC per call.'}`, 155);
  const params = paramsOf(r.url);
  const rel = related(r.category, slug);
  const breadcrumb = JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Sipiteno", item: "https://sipiteno.com" },
    { "@type": "ListItem", position: 2, name: "x402 catalog", item: "https://sipiteno.com/x402-catalog" },
    { "@type": "ListItem", position: 3, name: nm, item: url },
  ]});
  const software = JSON.stringify({ "@context": "https://schema.org", "@type": "SoftwareApplication", name: nm, applicationCategory: "DeveloperApplication", url, description: trunc(body, 300), offers: { "@type": "Offer", price, priceCurrency: "USD" } });

  const paramRows = params.length
    ? `<h2>Parameters</h2><ul>${params.map(p => `<li><code>${esc(p.name)}</code>${p.required ? ' (required)' : ''}${p.desc ? ' - ' + esc(p.desc) : ''}</li>`).join('')}</ul>`
    : '';
  const qs = params.map(p => `${esc(p.name)}=YOUR_${esc(p.name).toUpperCase()}`).join('&');
  const previewUrl = `${esc(r.url)}-preview${qs ? '?' + qs : ''}`;
  const curlBlock = `<h2>Run it with curl</h2>
<p>Free preview first (charged:false, no wallet needed):</p>
<pre style="background:#16202b;border-radius:8px;padding:14px;overflow-x:auto;font-size:13px;white-space:pre-wrap"><code>curl -sS "${previewUrl}"</code></pre>
<p>Example preview response shape:</p>
<pre style="background:#16202b;border-radius:8px;padding:14px;overflow-x:auto;font-size:13px;white-space:pre-wrap"><code>{
  "preview": true,
  "charged": false,
  "would_charge": true,
  "input_source": "caller",
  "decision": "paid call would settle $${free ? '0' : price}",
  "result": { ... }
}</code></pre>
<p>Paid call: repeat the same request without <code>-preview</code>; the endpoint answers <code>402</code> with a <code>PAYMENT-REQUIRED</code> challenge, your agent pays the USDC amount from a Base wallet and sends <code>X-PAYMENT</code>, and the same call returns the full JSON answer plus <code>PAYMENT-RESPONSE</code> (settlement receipt).</p>
<p>Large result arrays in previews may be truncated as <code>{"_note": "...", "first": [...]}</code> - the note says what was cut; the paid call returns the full array.</p>
<h2>Responses</h2>
<table style="border-collapse:collapse;font-size:14px">
<tr><td style="padding:4px 12px 4px 0"><code>200</code> (preview)</td><td>charged:false, verdict/answer for your input, no wallet needed</td></tr>
<tr><td style="padding:4px 12px 4px 0"><code>400</code></td><td>invalid input: body has <code>error</code>, <code>hint</code>, <code>example_query</code>, <code>paid_endpoint</code></td></tr>
<tr><td style="padding:4px 12px 4px 0"><code>402</code></td><td>payment required: challenge in <code>PAYMENT-REQUIRED</code> header and body; pay and retry the same request with <code>X-PAYMENT</code></td></tr>
<tr><td style="padding:4px 12px 4px 0"><code>429</code></td><td>preview rate limit reached; wait, or run the paid endpoint</td></tr>
<tr><td style="padding:4px 12px 4px 0"><code>200</code> (paid)</td><td>full answer + <code>PAYMENT-RESPONSE</code> settlement receipt</td></tr>
</table>`;
  const relLinks = `<h2>More x402 tools</h2><ul>${rel.map(x => {
    const s = pageSlug(x.url);
    return `<li><a href="/x402-tools/${s}">${esc(toolName(x))}</a></li>`;
  }).join('')}</ul>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(meta)}">
<link rel="canonical" href="${url}">
<script type="application/ld+json">${breadcrumb}</script>
<script type="application/ld+json">${software}</script>
<style>
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.6 -apple-system, "Segoe UI", Roboto, sans-serif; background: #0b0f14; color: #e6edf3; }
main { max-width: 780px; margin: 0 auto; padding: 40px 20px 80px; }
.crumbs { font-size: 13px; color: #8b949e; margin-bottom: 24px; }
.crumbs a { color: #8b949e; }
h1 { font-size: 30px; margin: 0 0 8px; }
.badge { display: inline-block; font-size: 13px; background: #16202b; border: 1px solid #2d3d4d; border-radius: 20px; padding: 2px 12px; margin: 4px 6px 12px 0; color: #9fb3c8; }
.price { color: #4ade80; font-weight: 600; }
.cta { display: inline-block; background: #1d4ed8; color: #fff; text-decoration: none; font-weight: 600; border-radius: 8px; padding: 10px 18px; margin: 12px 12px 0 0; }
.cta.ghost { background: transparent; border: 1px solid #2d3d4d; color: #9fb3c8; }
h2 { font-size: 20px; margin-top: 36px; }
code { background: #16202b; border-radius: 4px; padding: 1px 6px; font-size: 14px; }
a { color: #7dd3fc; }
ul { padding-left: 20px; }
footer { border-top: 1px solid #1e293b; margin-top: 48px; padding-top: 20px; font-size: 14px; color: #8b949e; }
</style>
</head>
<body>
<main>
<p class="crumbs"><a href="/">Sipiteno</a> &rsaquo; <a href="/x402-catalog">x402 catalog</a> &rsaquo; ${esc(nm)}</p>
<h1>${esc(nm)}</h1>
<p class="badge"><span class="price">${free ? 'Free' : '$' + price + ' per call'}</span></p>
<p class="badge">${free ? 'No charge' : 'USDC on Base'}</p>
<p class="badge">no API key</p>
<p class="badge">x402 v2</p>
<p>${esc(body)}</p>
<p>${free ? 'Agents call this API free: no account, no API key, no monthly plan. Send a GET request, get the full JSON answer.' : 'Agents pay per call with the x402 protocol: the endpoint answers HTTP 402 with a payment challenge, your agent pays from a Base USDC wallet in one header, and the same call returns the full JSON answer. No account, no API key, no monthly plan.'}</p>
<p><a class="cta" href="${esc(r.url)}-preview">Try the free preview</a><a class="cta ghost" href="${esc(r.url)}">Endpoint docs (402 challenge)</a></p>
${paramRows}
${curlBlock}
<h2>Machine discovery</h2>
<p>Agent-readable listings: <a href="/.well-known/x402">/.well-known/x402</a> &middot; <a href="/openapi.json">openapi.json</a> &middot; <a href="/llms.txt">llms.txt</a> &middot; MCP at <a href="/api/mcp-x402">/api/mcp-x402</a>.</p>
${relLinks}
<footer>Sipiteno runs ${FACTS.count} machine-payable APIs on Base. See the full <a href="/x402-catalog">x402 catalog</a>.</footer>
</main>
</body>
</html>
`;
  if (title.length > 60 || meta.length > 155) over++;
  const dir = join(H, 'public/x402-tools', slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
  written++;
}
console.log(`written ${written} tool pages | over-cap: ${over}`);
