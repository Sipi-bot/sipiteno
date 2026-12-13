// Relay bridge executor: reads /tmp/relay-quote.json, sends approve + deposit
// txs from the payer key (passed via PK env, never staged to disk), then polls
// Relay intent status until delivered or timeout.
import { createWalletClient, createPublicClient, http, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import { readFileSync } from 'fs';

const pk = process.env.PK;
if (!pk || !pk.startsWith('0x')) throw new Error('PK env missing');
const quote = JSON.parse(readFileSync('/tmp/relay-quote.json', 'utf8'));
const account = privateKeyToAccount(pk);
const wallet = createWalletClient({ account, chain: base, transport: http('https://base-rpc.publicnode.com') });
const pub = createPublicClient({ chain: base, transport: http('https://base-rpc.publicnode.com') });

async function sendStep(step) {
  const item = step.items[0];
  const data = item.data;
  const hash = await wallet.sendTransaction({
    to: data.to,
    data: data.data,
    value: data.value && data.value !== '0' ? BigInt(data.value) : undefined,
    gas: data.gas ? BigInt(data.gas) : undefined,
    maxFeePerGas: data.maxFeePerGas ? BigInt(data.maxFeePerGas) : undefined,
    maxPriorityFeePerGas: data.maxPriorityFeePerGas ? BigInt(data.maxPriorityFeePerGas) : undefined,
  });
  console.log(step.id, 'tx:', hash);
  const rcpt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  console.log(step.id, 'status:', rcpt.status, 'block:', rcpt.blockNumber);
  if (rcpt.status !== 'success') throw new Error(step.id + ' failed on-chain');
  return hash;
}

for (const step of quote.steps) {
  if (step.kind === 'transaction') await sendStep(step);
  else console.log('skip non-transaction step:', step.id);
}

const statusUrl = 'https://api.relay.link/intents/status/v3?requestId=' + quote.requestId;
for (let i = 0; i < 60; i++) {
  await new Promise(r => setTimeout(r, 10_000));
  const res = await fetch(statusUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const j = await res.json();
  const status = j.status || (j.data && j.data.status);
  console.log('poll', i, 'status:', status);
  if (status === 'success') { console.log('DELIVERED'); break; }
  if (status === 'failure' || status === 'refund') { console.log('FAILED:', JSON.stringify(j).slice(0, 300)); process.exit(1); }
}
