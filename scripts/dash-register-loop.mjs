#!/usr/bin/env node
// Patient x402dash register loop: rounds every 8 min, up to MAX_ROUNDS,
// up to 6 POSTs per round, stops on 429 (window closed). Prunes backlog.
// Logs to ~/sipiteno/catalog-sweep.log
import fs from 'fs';
const ROOT = '/Users/sipi/sipiteno';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const MAX_ROUNDS = Number(process.env.ROUNDS || 30);
const INTERVAL_MS = 8 * 60 * 1000;

function log(line) {
  fs.appendFileSync(ROOT + '/catalog-sweep.log', new Date().toISOString() + ' dash-loop ' + line + '\n');
}

function readBk() { return JSON.parse(fs.readFileSync(ROOT + '/DISTRIBUTION-BACKLOG.json', 'utf8')); }
function writeBk(bk) { fs.writeFileSync(ROOT + '/DISTRIBUTION-BACKLOG.json', JSON.stringify(bk, null, 1)); }

const manifest = JSON.parse(fs.readFileSync(ROOT + '/public/.well-known/x402', 'utf8'));
const res = manifest.resources || manifest;

for (let round = 1; round <= MAX_ROUNDS; round++) {
  const bk = readBk();
  const queue = (bk.dash_pending || []).filter(Boolean);
  if (!queue.length) { log('queue empty, done'); process.exit(0); }
  let done = 0;
  for (const slug of queue.slice(0, 6)) {
    const r = res.find((x) => x.url.includes('/' + slug));
    if (!r) { bk.dash_pending = bk.dash_pending.filter((s) => s !== slug); log(slug + ' not-in-manifest, removed'); continue; }
    let out;
    try {
      const resp = await fetch('https://api.x402dash.com/v1/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ url: r.url, name: r.name, description: String(r.description || '').slice(0, 400), category: r.category || 'AI & Machine Learning', tags: ['x402'] }),
        signal: AbortSignal.timeout(30000),
      });
      const d = await resp.text();
      out = { s: resp.status, d: d.slice(0, 80) };
    } catch (e) { out = { s: 0, d: String(e).slice(0, 60) }; }
    log(`${slug} ${out.s} ${out.d}`);
    if (out.s === 201 || out.s === 409) { bk.dash_pending = bk.dash_pending.filter((s) => s !== slug); done++; }
    else if (out.s === 400) { bk.dash_pending = bk.dash_pending.filter((s) => s !== slug); log(slug + ' permanent 400, removed from queue'); }
    else if (out.s === 429 || out.s === 0) break;
    await new Promise((r2) => setTimeout(r2, 5000));
  }
  bk.dash_covered = 305 - (bk.dash_pending || []).length;
  writeBk(bk);
  log(`round ${round}: done this round ${done}, queue left ${(bk.dash_pending || []).length}`);
  if (round < MAX_ROUNDS) await new Promise((r2) => setTimeout(r2, INTERVAL_MS));
}
log('rounds exhausted, exiting');
