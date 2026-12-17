// Challenge quality audit v2: the 402 JSON BODY carries the full envelope
// (header is slim by B1 17 Dec). Verify bazaar input/output, price triple-match
// (body vs catalog vs openapi), resource echo, guidance fields.
import fs from "fs";

const manifest = JSON.parse(fs.readFileSync("/Users/sipi/sipiteno/public/openapi.json", "utf8"));
const catalog = await (await fetch("https://sipiteno.com/.well-known/x402")).json();
const priceByPath = {};
for (const r of catalog.resources || []) {
  const acc = (r.x402 && r.x402.accepts) || r.accepts || [];
  priceByPath[r.url.replace("https://sipiteno.com", "")] = acc[0] && acc[0].amount;
}
const UA = { "User-Agent": "sipiteno-challenge-audit/2.0" };

const paths = Object.keys(manifest.paths).filter(p => manifest.paths[p].get);
const sample = [];
const stride = Math.max(1, Math.floor(paths.length / 60));
for (let i = 0; i < paths.length; i += stride) sample.push(paths[i]);
sample.push("/api/x402/x402-seller-safety", "/api/x402/x402-bazaar-metadata", "/api/x402/preflight");

const problems = [];
let checked = 0;
for (const p of sample) {
  let r;
  try { r = await fetch("https://sipiteno.com" + p, { headers: UA, signal: AbortSignal.timeout(25000) }); }
  catch (e) { problems.push(`${p}: FETCH ${String(e).slice(0, 50)}`); continue; }
  if (r.status !== 402) { problems.push(`${p}: expected 402 got ${r.status}`); continue; }
  let ch;
  try { ch = await r.json(); } catch { problems.push(`${p}: 402 body not JSON`); continue; }
  checked++;
  if (ch.x402Version !== 2) problems.push(`${p}: x402Version ${ch.x402Version}`);
  if (!ch.resource || !ch.resource.url.endsWith(p)) problems.push(`${p}: resource.url mismatch`);
  const cprice = ch.accepts && ch.accepts[0] && ch.accepts[0].amount;
  const mprice = priceByPath[p];
  if (mprice && cprice && mprice !== cprice) problems.push(`${p}: price catalog ${mprice} != body ${cprice}`);
  const op = manifest.paths[p].get || {};
  const meta = op["x-payment-info"] || {};
  if (meta.price_atomic !== undefined && String(meta.price_atomic) !== String(cprice)) {
    problems.push(`${p}: price openapi ${meta.price_atomic} != body ${cprice}`);
  }
  const bz = ch.extensions && ch.extensions.bazaar;
  if (!bz || !bz.info || !bz.info.input || !bz.info.output) problems.push(`${p}: bazaar ext incomplete`);
  if (!ch.howto || !ch.payment_safety) problems.push(`${p}: missing howto/payment_safety`);
  if (!ch.facilitator && !ch.facilitatorCdp) problems.push(`${p}: missing facilitator`);
}

console.log(JSON.stringify({ sampled: sample.length, challenges_checked: checked, problems: problems.length, problems_list: problems.slice(0, 30) }, null, 1));
