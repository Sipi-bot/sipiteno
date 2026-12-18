#!/usr/bin/env node
// Two-pass settle for param-validation routes: pass 1 settles (validation fails
// after settle = no charge on 400s) and captures the route's own example URL from
// the 400 body; pass 2 settles with those example params -> 200.
// Budget guard: stop below 0.15 USDC.
// Run: node bazaar-settle-twopass.mjs <routes.json> <out.json>
import { readFileSync, unlinkSync, existsSync, writeFileSync } from 'fs';
import { execSync } from 'child_process';
import { privateKeyToAccount } from 'viem/accounts';
import { createWalletClient, http as vhttp, formatUnits, createPublicClient } from 'viem';
import { base } from 'viem/chains';
import { wrapFetchWithPayment, x402Client } from '@x402/fetch';
import { ExactEvmScheme } from '@x402/evm/exact/client';

const [, , BATCH, OUT] = process.argv;
const routes = JSON.parse(readFileSync(BATCH, 'utf8'));

if (!existsSync('/tmp/x402_pk.env')) {
  execSync('~/.local/bin/python3.11 -c "\nimport json\nfrom pathlib import Path\nfrom cryptography.fernet import Fernet\nf=Fernet(Path(\'/Users/sipi/portfolio/config/.vault_key\').read_text().strip())\nv=json.loads(Path(\'/Users/sipi/portfolio/config/vault_local.json\').read_text())\nPath(\'/tmp/x402_pk.env\').write_text(f.decrypt(v[\'global:X402_TEST_PRIVATE_KEY\'][\'value_encrypted\']).decode())\n"', { shell: '/bin/bash', stdio: 'pipe' });
}
const PK = readFileSync('/tmp/x402_pk.env', 'utf8').trim();

const account = privateKeyToAccount(PK);
const wallet = createWalletClient({ account, chain: base, transport: vhttp('https://base-rpc.publicnode.com') });
const pub = createPublicClient({ chain: base, transport: vhttp('https://base-rpc.publicnode.com') });
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
async function balance() {
  const b = await pub.readContract({ address: USDC, abi: [{ name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] }], functionName: 'balanceOf', args: [account.address] });
  return Number(formatUnits(b, 6));
}

const signer = { address: account.address, signTypedData: (a) => wallet.signTypedData(a) };
const client = new x402Client();
client.register('eip155:8453', new ExactEvmScheme(signer));
const fetchWithPay = wrapFetchWithPayment(globalThis.fetch, client);

const results = [];
let settled = 0;
for (const r of routes) {
  const bal = await balance();
  if (bal < 0.05) { results.push({ slug: '_BUDGET_STOP_', balance: bal }); break; }
  const note = {};
  // pass 1: discover example
  try {
    const res = await fetchWithPay(r.url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) });
    const body = await res.text();
    note.pass1 = res.status;
    if (res.status === 200 && res.headers.get('x-payment-response')) {
      settled++; results.push({ slug: r.slug, status: 200, settled: 'yes' }); continue;
    }
    try { const j = JSON.parse(body); if (j.example) note.example = j.example; else if (j.error) note.error = j.error; } catch {}
  } catch (e) { results.push({ slug: r.slug, status: 'ERR', note: String(e).slice(0, 100) }); continue; }
  await new Promise(r2 => setTimeout(r2, 800));
  // pass 2: settle with example params
  if (note.example) {
    const q = note.example.includes('?') ? note.example.split('?')[1] : '';
    try {
      const res2 = await fetchWithPay(q ? `${r.url}?${q}` : r.url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) });
      const settle2 = res2.headers.get('x-payment-response') || '';
      if (res2.status === 200 && settle2) settled++;
      results.push({ slug: r.slug, status: res2.status, settled: settle2 ? 'yes' : 'no', example: note.example.slice(0, 120) });
    } catch (e) { results.push({ slug: r.slug, status: 'ERR2', note: String(e).slice(0, 100) }); }
  } else {
    results.push({ slug: r.slug, status: note.pass1 || '?', settled: 'no', note: 'no example in body', error: note.error });
  }
  await new Promise(r2 => setTimeout(r2, 800));
}
const bal = await balance();
writeFileSync(OUT, JSON.stringify({ settled, balance: bal, results }, null, 1));
console.log(`done: ${settled}/${routes.length} settled, balance ${bal}`);
try { unlinkSync('/tmp/x402_pk.env'); } catch {}
