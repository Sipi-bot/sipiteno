#!/usr/bin/env node
// Settle-driven CDP Bazaar indexing for priority routes.
// Working pattern: wrapFetchWithPayment + viem wallet client (manual signer wrapper
// produced invalid_payment_signature at CDP verify - do not revert).
// PK from Fernet vault via /tmp, never printed. Run: node bazaar-settle-priority.mjs
import { readFileSync, unlinkSync, existsSync } from 'fs';
import { execSync } from 'child_process';
import { privateKeyToAccount } from 'viem/accounts';
import { createWalletClient, http as vhttp } from 'viem';
import { base } from 'viem/chains';
import { wrapFetchWithPayment, x402Client } from '@x402/fetch';
import { ExactEvmScheme } from '@x402/evm/exact/client';

if (!existsSync('/tmp/x402_pk.env')) {
  execSync('~/.local/bin/python3.11 -c "\nimport json\nfrom pathlib import Path\nfrom cryptography.fernet import Fernet\nf=Fernet(Path(\'/Users/sipi/portfolio/config/.vault_key\').read_text().strip())\nv=json.loads(Path(\'/Users/sipi/portfolio/config/vault_local.json\').read_text())\nPath(\'/tmp/x402_pk.env\').write_text(f.decrypt(v[\'global:X402_TEST_PRIVATE_KEY\'][\'value_encrypted\']).decode())\n"', { shell: '/bin/bash', stdio: 'pipe' });
}
const PK = readFileSync('/tmp/x402_pk.env', 'utf8').trim();

const account = privateKeyToAccount(PK);
const wallet = createWalletClient({ account, chain: base, transport: vhttp('https://base-rpc.publicnode.com') });
const signer = { address: account.address, signTypedData: (a) => wallet.signTypedData(a) };
const client = new x402Client();
client.register('eip155:8453', new ExactEvmScheme(signer));
const fetchWithPay = wrapFetchWithPayment(globalThis.fetch, client);

const ROUTES = [
  ['x402-pii-redact', 'text=Hello+world+my+email+is+test%40example.com+and+card+4111+1111+1111+1111'],
  ['x402-splits-validator', 'pay_to=9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM&splits=' + encodeURIComponent('[{"wallet":"4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1ogpKz9T6y6VjKxWcP","amount_atomic":1000,"memo":"royalty"}]') + '&chain=solana'],
  ['x402-figma-seat-cost', 'editor_seats_total=5&editor_seats_active_30d=3&editor_seat_price_usd=12'],
  ['x402-search-api-cost', 'search_ops_month=500000&records_indexed=200000&plan_price_usd=49&included_ops=100000&overage_per_1k_usd=0.9&cacheable_pct=15'],
  ['x402-image-cdn-cost', 'transformations_month=420000&included_transformations=400000&transform_overage_per_1k_usd=1&bandwidth_gb=600&bandwidth_overage_per_gb_usd=0.1&plan_price_usd=89&avif_webp_pct=10'],
  ['x402-realtime-connections-cost', 'peak_concurrent_connections=12000&included_connections=10000&connection_overage_per_unit_usd=0.01&messages_month=2500000&message_block_price_usd=0.25&plan_price_usd=49'],
  ['x402-headless-cms-cost', 'content_editors=6&editor_seat_price_usd=45&api_calls_month=250000&included_api_calls=100000&api_overage_per_100k_usd=15&assets_gb=80&asset_overage_per_gb_usd=0.5&plan_price_usd=499&publish_frequency_per_week=2'],
];

const results = [];
for (const [slug, qs] of ROUTES) {
  const url = `https://sipiteno.com/api/x402/${slug}?${qs}`;
  try {
    const res = await fetchWithPay(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) });
    const settle = res.headers.get('x-payment-response') || '';
    const body = await res.text();
    results.push({ slug, status: res.status, settled: settle ? 'yes' : 'no', head: body.slice(0, 90) });
  } catch (e) {
    results.push({ slug, status: 'ERR', note: String(e).slice(0, 140) });
  }
  await new Promise(r => setTimeout(r, 1200));
}
console.log(JSON.stringify(results, null, 1));
try { unlinkSync('/tmp/x402_pk.env'); } catch {}
