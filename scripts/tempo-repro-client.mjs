// Client leg of the repro: mppx client pays the local server once.
import { privateKeyToAccount } from 'viem/accounts';
import { Mppx, tempo } from 'mppx/client';

const account = privateKeyToAccount(process.env.PK);
const mppx = Mppx.create({ methods: [tempo({ account })] });
const res = await mppx.fetch('http://127.0.0.1:8787/api/x402/x402-refund-sla', {
  headers: { 'User-Agent': 'Mozilla/5.0 (repro)' },
});
console.log('final status:', res.status);
console.log('body:', (await res.text()).slice(0, 200));
