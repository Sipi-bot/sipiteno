import { createPublicClient, createWalletClient, http, encodeFunctionData, formatEther } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import { readFileSync } from 'fs';

const pk = readFileSync('/tmp/x402key', 'utf8').trim();
const acc = privateKeyToAccount(pk.startsWith('0x') ? pk : '0x' + pk);
const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const ABI = [{ name: 'register', type: 'function', stateMutability: 'nonPayable', inputs: [], outputs: [{ type: 'uint256' }] }];
const pub = createPublicClient({ chain: base, transport: http('https://base.publicnode.com') });
const wallet = createWalletClient({ account: acc, chain: base, transport: http('https://base.publicnode.com') });

const data = encodeFunctionData({ abi: ABI });
const sim = await pub.call({ account: acc.address, to: REGISTRY, data });
console.log('simulation ok');
const hash = await wallet.sendTransaction({ to: REGISTRY, data, gas: 200000n });
console.log('tx:', hash);
const rec = await pub.waitForTransactionReceipt({ hash, timeout: 60000 });
console.log('status:', rec.status === 'success' ? 'SUCCESS' : 'FAILED', '| block:', rec.blockNumber, '| gasUsed:', rec.gasUsed.toString());
const bal = await pub.getBalance({ address: acc.address });
console.log('ETH left:', formatEther(bal));
