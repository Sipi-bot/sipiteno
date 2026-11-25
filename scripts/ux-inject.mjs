#!/usr/bin/env node
/**
 * ux-inject.mjs — idempotent a11y/mobile head injection for served HTML.
 * Usage: node scripts/ux-inject.mjs [dir ...]   (default: repo root)
 * For each *.html (excluding node_modules/dist/.git):
 *  - <link rel="stylesheet" href="/ux-polish.css"> last in <head>
 *  - <meta name="theme-color"> / <meta name="color-scheme"> if missing (light)
 *  - <a class="ux-skip" href="#main"> as first child of <body>
 *  - id="main" on first <main>, else first <h1>
 */
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['.'];
const SKIP_DIRS = new Set(['node_modules', '.git', '.hermes']);
let changed = 0, scanned = 0, warned = 0;

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry) || entry.startsWith('.git')) continue;
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (extname(p) === '.html') yield p;
  }
}

function inject(html) {
  const notes = [];
  if (!/<\/head>/i.test(html)) return { html, notes: ['no </head> — skipped'] };

  // 1. stylesheet, last in head
  if (!html.includes('ux-polish.css')) {
    html = html.replace(/<\/head>/i, ' <link rel="stylesheet" href="/ux-polish.css">\n</head>');
    notes.push('css-link');
  }

  // 2. theme-color / color-scheme (site default is a light white theme)
  if (!/name=["']theme-color["']/i.test(html)) {
    html = html.replace(/<\/head>/i, ' <meta name="theme-color" content="#ffffff">\n</head>');
    notes.push('theme-color');
  }
  if (!/name=["']color-scheme["']/i.test(html)) {
    html = html.replace(/<\/head>/i, ' <meta name="color-scheme" content="light">\n</head>');
    notes.push('color-scheme');
  }

  // 3. skip link as first child of <body> (skip if any skip-to-#main link exists)
  if (!html.includes('ux-skip') && !/<a[^>]+href=["']#main["']/i.test(html)) {
    const m = html.match(/<body[^>]*>/i);
    if (m) {
      html = html.replace(m[0], m[0] + '\n<a class="ux-skip" href="#main">Skip to content</a>');
      notes.push('skip-link');
    }
  }

  // 4. id="main" on first <main>, else first <h1>
  if (!/id=["']main["']/.test(html)) {
    let m = html.match(/<main(\s[^>]*)?>/i);
    const tag = m ? 'main' : null;
    if (!m) m = html.match(/<h1(\s[^>]*)?>/i);
    if (m) {
      const open = m[0];
      const patched = /id\s*=/i.test(open)
        ? open.replace(/id\s*=\s*["'][^"']*["']/i, 'id="main"')
        : open.replace(/(<[a-z0-9]+)(\s[^>]*)?$/i, '$1 id="main"$2');
      html = html.replace(open, patched);
      notes.push(`id-main-on-${tag || 'h1'}`);
    } else {
      notes.push('WARN no <main>/<h1> for id=main');
    }
  }
  return { html, notes };
}

for (const root of roots) {
  for (const file of walk(root)) {
    scanned++;
    const before = readFileSync(file, 'utf8');
    const { html, notes } = inject(before);
    if (html !== before) {
      writeFileSync(file, html);
      changed++;
    }
    if (notes.some(n => n.startsWith('WARN'))) { warned++; console.warn(`${file}: ${notes.join(', ')}`); }
    else if (process.env.VERBOSE) console.log(`${relative(process.cwd(), file)}: ${notes.join(', ') || 'already ok'}`);
  }
}
console.log(`ux-inject: scanned ${scanned} html files, updated ${changed}, warnings ${warned}`);
