// E2E Tempo MPP payment test: mppx client pays https://sipiteno.com/api/x402/x402-refund-sla
// with the test payer key (PK env). Auto-handles 402 -> credential -> retry.
import { privateKeyToAccount } from 'viem/accounts';
import { Mppx, tempo } from 'mppx/client';
import { createPublicClient, http, formatUnits } from 'viem';

const pk = process.env.PK;
if (!pk || !pk.startsWith('0x')) throw new Error('PK env missing');
const account = privateKeyToAccount(pk);
console.log('payer:', account.address);

const mppx = Mppx.create({ methods: [tempo({ account })] });

const t0 = Date.now();
const res = await mppx.fetch('https://sipiteno.com/api/x402/x402-refund-sla', {
  headers: { 'User-Agent': 'Mozilla/5.0 (mppx-e2e-test)' },
});
console.log('final status:', res.status, 'in', Date.now() - t0, 'ms');
console.log('X-TEMPO-SETTLED:', res.headers.get('x-tempo-settled'));
const receipt = res.headers.get('receipt-proof');
console.log('RECEIPT-PROOF present:', !!receipt, receipt ? receipt.length + ' chars' : '');
const body = await res.text();
console.log('body head:', body.slice(0, 300));

// payer balance after
const pub = createPublicClient({ transport: http('https://rpc.tempo.xyz') });
const bal = await pub.readContract({
  address: '0x20C000000000000000000000b9537d11c60E8b50',
  abi: [{ name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] }],
  args: [account.address],
});
console.log('payer balance after:', formatUnits(bal, 6), 'USDC.e');
