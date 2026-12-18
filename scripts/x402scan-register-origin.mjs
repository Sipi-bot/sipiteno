#!/usr/bin/env node
// Headless x402scan origin registration via SIWX - no browser, no wizard.
// Run from a dir with viem installed (~/sipiteno has it):
//   VKEY=$(decrypt-x402-test-key) node x402scan-register-origin.mjs https://sipiteno.com
// Decrypt the test key straight into env; never write it to a file.
import { privateKeyToAccount } from 'viem/accounts';

const origin = process.argv[2];
if (!origin) { console.error('usage: node x402scan-register-origin.mjs <origin-url>'); process.exit(1); }
const pk = process.env.VKEY.startsWith('0x') ? process.env.VKEY : '0x' + process.env.VKEY;
const account = privateKeyToAccount(pk);

// 1. trigger the SIWX challenge (answers 402 with extensions['sign-in-with-x'].info)
const challengeRes = await fetch('https://www.x402scan.com/api/x402/registry/register-origin', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
  body: JSON.stringify({ origin }),
});
const challenge = await challengeRes.json();
const info = challenge?.extensions?.['sign-in-with-x']?.info;
if (!info) { console.error('no SIWX challenge:', JSON.stringify(challenge).slice(0, 300)); process.exit(1); }

// 2. EIP-4361 message built verbatim from the SERVER's info (nonce is server-issued,
//    single-use, ~5 min window - do not cache or reuse a challenge)
const numericChainId = parseInt(info.chainId.split(':')[1]);
const message = [
  `${info.domain} wants you to sign in with your Ethereum account:`,
  account.address,
  '',
  ...(info.statement ? [info.statement, ''] : []),
  `URI: ${info.uri}`,
  'Version: 1',
  `Chain ID: ${numericChainId}`,
  `Nonce: ${info.nonce}`,
  `Issued At: ${info.issuedAt}`,
  ...(info.expirationTime ? [`Expiration Time: ${info.expirationTime}`] : []),
].join('\n');

// 3. eip191 personal-sign
const signature = await account.signMessage({ message });

// 4. payload = server info spread + address + type + signature, base64 into the header
const payload = { ...info, address: account.address, type: 'eip191', signature };
const header = Buffer.from(JSON.stringify(payload)).toString('base64');

// 5. re-POST with the SIGN-IN-WITH-X header (exactly this case, not x-siwx)
const reg = await fetch('https://www.x402scan.com/api/x402/registry/register-origin', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'SIGN-IN-WITH-X': header },
  body: JSON.stringify({ origin }),
});
console.log('status:', reg.status);
console.log(await reg.text());
