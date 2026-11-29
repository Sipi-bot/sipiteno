#!/usr/bin/env node
/**
 * lcp-inject.mjs — mobile LCP for the research-list hero (homepage + /research-list).
 *
 * The designed hero is a client-rendered <section> (ResearchListHero). Until
 * the Vite CSS and the module bundle arrive, the prerendered H1 is a plain
 * document on a white page, so Lighthouse attributes LCP to the hydrated
 * hero (5.5s on the 22 Nov mobile audit of the previous homepage).
 *
 * This step, run on dist/ after ux-inject:
 *  1. Inlines critical fold CSS (tokens from src/index.css :root, type scale
 *     from ResearchListHero) so the prerendered H1 can paint as LCP.
 *  2. Loads the full stylesheets without blocking first paint.
 *  3. Moves the Vite entry module to the end of <body> (type=module is already
 *     deferred; placing it after the prerendered markup keeps the hero JS
 *     from competing with first paint).
 *
 * Idempotent. Does not change copy, prices, CSP, or legal text.
 * Usage: node scripts/lcp-inject.mjs [dir]   (default: dist)
 */
import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, extname, relative } from "node:path";

const root = process.argv[2] || "dist";
const SKIP_DIRS = new Set(["node_modules", ".git", ".hermes"]);

const CRITICAL_CSS = `/* lcp-critical-hero: fold styles matching ResearchListHero + src/index.css :root */
html:has(.prerender-hero), body:has(.prerender-hero) { margin: 0; background: hsl(217, 91%, 45%); }
.prerender-hero {
  box-sizing: border-box;
  min-height: 90dvh;
  margin: 0;
  max-width: none;
  padding: 5.5rem 1rem 8rem;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  line-height: 1.6;
  color: #fff;
  background: linear-gradient(to bottom right, hsl(217, 91%, 45%), hsl(217, 91%, 45%), hsl(217, 91%, 35%));
}
.prerender-hero > p:first-of-type {
  margin: 0 0 1rem;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: hsl(45, 100%, 50%);
}
.prerender-hero > h1 {
  margin: 0 0 1rem;
  max-width: 40rem;
  font-size: clamp(2rem, 4.2vw + 1rem, 3.75rem);
  font-weight: 700;
  line-height: 1.08;
  letter-spacing: -0.025em;
  color: #fff;
}
.prerender-hero p, .prerender-hero li, .prerender-hero h2, .prerender-hero h3 { color: rgba(255,255,255,0.9); }
.prerender-hero a { color: #fff; text-underline-offset: 2px; }
.prerender-hero [data-sip-answer] { color: #fff; }
`;

const STYLE_TAG = `<style id="lcp-critical-hero">\n${CRITICAL_CSS}</style>`;

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry) || entry.startsWith(".git")) continue;
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (extname(p) === ".html") yield p;
  }
}

function deferStylesheet(html, hrefPattern) {
  // Turn a render-blocking stylesheet into preload + noscript fallback.
  // Activation uses a tiny inline script already allowed by style/script 'unsafe-inline'.
  const re = new RegExp(`<link([^>]*rel=["']stylesheet["'][^>]*href=["']([^"']*${hrefPattern})["'][^>]*)>`, "i");
  // also handle href before rel
  const re2 = new RegExp(`<link([^>]*href=["']([^"']*${hrefPattern})["'][^>]*rel=["']stylesheet["'][^>]*)>`, "i");
  let m = html.match(re) || html.match(re2);
  if (!m) return html;
  const full = m[0];
  if (/rel=["']preload["']/.test(full) || /data-lcp-deferred/.test(full)) return html;
  const href = m[2];
  const replacement =
    `<link rel="preload" as="style" href="${href}" data-lcp-deferred="1">\n` +
    `<noscript><link rel="stylesheet" href="${href}"></noscript>`;
  return html.replace(full, replacement);
}

function activateDeferredCssScript(html) {
  if (html.includes("data-lcp-activate")) return html;
  const script =
    `<script data-lcp-activate="1">` +
    `document.querySelectorAll('link[rel="preload"][as="style"][data-lcp-deferred]').forEach(function(l){` +
    `l.addEventListener('load',function(){l.rel='stylesheet'});` +
    `if(l.sheet) l.rel='stylesheet';` +
    `});</script>`;
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, script + "\n</body>");
  }
  return html + script;
}

function moveModuleToBody(html) {
  const re = /<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/i;
  const m = html.match(re);
  if (!m) return html;
  // Already last child of body?
  const after = html.slice(html.indexOf(m[0]) + m[0].length);
  if (/^\s*<\/body>/i.test(after) || /<\/body>/i.test(after) && !/<script type="module"/i.test(html.slice(0, html.indexOf(m[0])))) {
    // still move if it's in <head>
  }
  const inHead = html.slice(0, html.toLowerCase().indexOf("</head>")).includes(m[0]);
  if (!inHead) return html;
  html = html.replace(m[0], "");
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, m[0] + "\n</body>");
  }
  return html + m[0];
}

function inject(html) {
  if (!html.includes("prerender-hero")) return { html, changed: false };
  let out = html;
  if (!out.includes('id="lcp-critical-hero"')) {
    if (!/<\/head>/i.test(out)) return { html, changed: false };
    out = out.replace(/<\/head>/i, STYLE_TAG + "\n</head>");
  }
  out = deferStylesheet(out, "/assets/[^\"']+\\.css");
  out = deferStylesheet(out, "/ux-polish\\.css");
  out = activateDeferredCssScript(out);
  out = moveModuleToBody(out);
  return { html: out, changed: out !== html };
}

let scanned = 0, updated = 0, heroPages = 0;
for (const file of walk(root)) {
  scanned++;
  const before = readFileSync(file, "utf8");
  if (before.includes("prerender-hero")) heroPages++;
  const { html, changed } = inject(before);
  if (changed) {
    writeFileSync(file, html);
    updated++;
    if (process.env.VERBOSE) console.log(relative(process.cwd(), file));
  }
}
console.log(`lcp-inject: scanned ${scanned} html files, hero pages ${heroPages}, updated ${updated}`);
