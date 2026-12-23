// Transfer agent id 1240135 to payTo wallet 0xe30f (owner-approved "Так для ARL", ARL requested).
// Key never printed. Prints tx hash and receipt only.
import { createPublicClient, createWalletClient, http, formatEther } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import { execFileSync } from 'node:child_process';

const key = execFileSync('/usr/bin/security', ['find-generic-password', '-s', 'sipiteno-x402-payer', '-w'], { encoding: 'utf8' }).trim();
const account = privateKeyToAccount('0x' + key.replace(/^0x/, ''));
if (account.address.toLowerCase() !== '0x7875afc948336f767d5dcbb6824bbf7d5d5b1145') {
  console.log('ABORT: derived address mismatch'); process.exit(1);
}
const pc = createPublicClient({ chain: base, transport: http('https://mainnet.base.org') });
const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const FROM = '0x7875afC948336F767d5dcbB6824Bbf7D5d5B1145';
const TO = '0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85';
const TOKEN_ID = 1240135n;

// sanity: current owner must be FROM
const abi = [{ name: 'ownerOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'tokenId', type: 'uint256' }], outputs: [{ type: 'address' }] }];
const owner = await pc.readContract({ address: REGISTRY, abi, functionName: 'ownerOf', args: [TOKEN_ID] });
console.log('current owner:', owner);
if (owner.toLowerCase() !== FROM.toLowerCase()) { console.log('ABORT: owner mismatch'); process.exit(1); }

const gasPrice = await pc.getGasPrice();
const walletClient = createWalletClient({ account, chain: base, transport: http('https://mainnet.base.org') });
const hash = await walletClient.sendTransaction({
  to: REGISTRY,
  value: 0n,
  data: '0x23b872dd' +
    FROM.slice(2).toLowerCase().padStart(64, '0') +
    TO.slice(2).toLowerCase().padStart(64, '0') +
    TOKEN_ID.toString(16).padStart(64, '0'),
  gas: 100000n,
  maxFeePerGas: gasPrice * 3n,
  maxPriorityFeePerGas: 10000000n,
});
console.log('TX HASH:', hash);
const receipt = await pc.waitForTransactionReceipt({ hash, timeout: 180_000 });
console.log('status:', receipt.status, '| gasUsed:', Number(receipt.gasUsed));
const ownerAfter = await pc.readContract({ address: REGISTRY, abi, functionName: 'ownerOf', args: [TOKEN_ID] });
console.log('owner after:', ownerAfter, ownerAfter.toLowerCase() === TO.toLowerCase() ? 'OK (payTo owns id)' : 'MISMATCH');
