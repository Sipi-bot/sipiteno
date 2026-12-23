// Send ERC-8004 registration from ops wallet 0x7875 (owner-approved Path 1, 21 Dec 2026).
// Key is read from macOS Keychain and NEVER printed. Prints tx hash and receipt status only.
import { createPublicClient, createWalletClient, http, parseGwei, formatEther } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import { execFileSync } from 'node:child_process';

const key = execFileSync('/usr/bin/security', ['find-generic-password', '-s', 'sipiteno-x402-payer', '-w'], { encoding: 'utf8' }).trim();

const account = privateKeyToAccount('0x' + key.replace(/^0x/, ''));
if (account.address.toLowerCase() !== '0x7875afc948336f767d5dcbb6824bbf7d5d5b1145') {
  console.log('ABORT: derived address mismatch');
  process.exit(1);
}
console.log('signer:', account.address);

const publicClient = createPublicClient({ chain: base, transport: http('https://mainnet.base.org') });

const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const DATA = '0xf2c298be00000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000371646174613a6170706c69636174696f6e2f6a736f6e3b6261736536342c65794a306558426c496a6f696148523063484d364c79396c6158427a4c6d5630614756795a5856744c6d39795a793946535642544c325670634330344d44413049334a6c5a326c7a64484a6864476c76626931324d534973496d3568625755694f694a5461584270644756756279426e59584d675a6d566c63794973496d526c63324e796158423061573975496a6f6954476c325a53426e59584d6763484a705932567a49475a76636942466447686c636d563162534268626d5167516d467a5a534276646d5679494867304d44497549454e6f59584a6e5a575167623235736553423361475675494746304947786c59584e30494739755a53426a61474670626942795a584e7662485a6c63793467526e4a6c5a534277636d5632615756334f69426f64485277637a6f764c334e7063476c305a5735764c6d4e766253396863476b76654451774d69396e59584d745a6d566c63793177636d5632615756334969776963325679646d6c6a5a584d694f6c7437496d3568625755694f694a335a5749694c434a6c626d527762326c7564434936496d68306448427a4f69387663326c776158526c626d3875593239744c324677615339344e4441794c3264686379316d5a57567a496e31644c434a344e44417955335677634739796443493664484a315a53776959574e3061585a6c496a7030636e566c4c434a68636d77694f6e7369646d567963326c76626949364d53776963324e6f5a57316c496a6f696458423062794973496d356c64486476636d73694f694a6c615841784e5455364f4451314d794973496d467a63325630496a6f694d4867344d7a4d314f446c6d513051325a5552694e6b55774f475930597a64444d7a4a454e4759334d5749314e474a6b515441794f54457a49697769645735706446427961574e6c496a6f694d6a41774d434973496e5675615851694f694a6a595778734969776963474635564738694f6949776547557a4d475935593259344f475134515745344f5749334d6a59314e6a67314d7a453459546468596a41344e5551345a5452694f4455694c434a6d59574e7062476c305958527663694936496a42345a544d775a6a6c6a5a6a67345a44684259546735596a63794e6a55324f44557a4d5468684e3246694d4467315244686c4e4749344e534a3966513d3d0000000000000000000000000000000000000000';

const gasPrice = await publicClient.getGasPrice();
const maxFee = gasPrice * 3n; // generous buffer
const maxPriority = parseGwei('0.01');
console.log('gasPrice gwei:', Number(gasPrice) / 1e9, '| maxFeePerGas gwei:', Number(maxFee) / 1e9);

const nonce = await publicClient.getTransactionCount({ address: account.address });
const balance = await publicClient.getBalance({ address: account.address });
console.log('nonce:', nonce, '| balance ETH:', formatEther(balance));

const walletClient = createWalletClient({ account, chain: base, transport: http('https://mainnet.base.org') });

const hash = await walletClient.sendTransaction({
  to: REGISTRY,
  value: 0n,
  data: DATA,
  gas: 800000n,
  maxFeePerGas: maxFee,
  maxPriorityFeePerGas: maxPriority,
  nonce,
});
console.log('TX HASH:', hash);

const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
console.log('status:', receipt.status, '| block:', Number(receipt.blockNumber), '| gasUsed:', Number(receipt.gasUsed));
for (const log of receipt.logs) {
  console.log('topic0:', log.topics[0]);
  if (log.topics.length >= 3) console.log('  topics1-2:', log.topics[1], log.topics[2]);
}
