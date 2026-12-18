#!/usr/bin/env node
// Bazaar settle-driven indexing for a JSON batch: [{slug, url, params}].
// Working client pattern: wrapFetchWithPayment + viem wallet client.
// PK from Fernet vault via /tmp, never printed. Budget guard: stop below 0.15 USDC.
// Run: node bazaar-settle-batch.mjs <batch.json> <out.json>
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
  if (settled % 20 === 0 && settled > 0) {
    const bal = await balance();
    if (bal < 0.15) { results.push({ slug: '_BUDGET_STOP_', balance: bal }); break; }
  }
  const qs = new URLSearchParams(r.params).toString();
  const url = qs ? `${r.url}?${qs}` : r.url;
  try {
    const res = await fetchWithPay(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) });
    const settleHdr = res.headers.get('x-payment-response') || '';
    const body = await res.text();
    if (res.status === 200 && settleHdr) settled++;
    results.push({ slug: r.slug, status: res.status, settled: settleHdr ? 'yes' : 'no', head: body.slice(0, 60) });
  } catch (e) {
    results.push({ slug: r.slug, status: 'ERR', note: String(e).slice(0, 120) });
  }
  await new Promise(r2 => setTimeout(r2, 1000));
}
const bal = await balance();
writeFileSync(OUT, JSON.stringify({ settled, balance: bal, results }, null, 1));
console.log(`done: ${settled}/${routes.length} settled, balance ${bal}`);
try { unlinkSync('/tmp/x402_pk.env'); } catch {}
