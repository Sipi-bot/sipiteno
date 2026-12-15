#!/usr/bin/env node
/**
 * On-chain payments audit: all USDC transfers INTO payTo on Base via CDP Node RPC.
 * Classifies payers vs known test wallets. No secrets printed.
 */
import { readFileSync } from 'fs';
import crypto from 'crypto';

const HOME = process.env.HOME;
const CDP_ID = process.env.CDP_ID;
const CDP_SECRET = process.env.CDP_SECRET;

function b64url(b) { return Buffer.from(b).toString('base64url'); }
function cdpJwt(method, host, path) {
  const now = Math.floor(Date.now() / 1000);
  const raw = Buffer.from(String(CDP_SECRET).replace(/\\n/g, '\n').trim(), 'base64');
  const header = { alg: 'EdDSA', kid: CDP_ID, typ: 'JWT', nonce: crypto.randomBytes(16).toString('hex') };
  const claims = { sub: CDP_ID, iss: 'cdp', uris: [`${method} ${host}${path}`], iat: now, nbf: now, exp: now + 120 };
  const si = b64url(JSON.stringify(header)) + '.' + b64url(JSON.stringify(claims));
  const key = crypto.createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: b64url(raw.subarray(0, 32)), x: b64url(raw.subarray(32)) }, format: 'jwk' });
  const sig = crypto.sign(null, Buffer.from(si), key);
  return si + '.' + b64url(sig);
}
const HOST = 'api.developer.coinbase.com';
const RPC = `https://${HOST}/rpc/v1/base/`;
async function rpc(method, params) {
  const path = '/rpc/v1/base/' + encodeURIComponent(CDP_ID);
  const r = await fetch(RPC + encodeURIComponent(CDP_ID), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cdpJwt('POST', HOST, path) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json();
  if (j.error) throw new Error(method + ': ' + JSON.stringify(j.error).slice(0, 120));
  return j.result;
}
const PAYTO = '0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const T0 = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const TTO = '0x' + '0'.repeat(24) + PAYTO.slice(2);
const head = parseInt(await rpc('eth_blockNumber', []), 16);
console.log('head:', head);
const start = 44_000_000, CHUNK = 20000;
const found = [];
for (let b = start; b <= head; b += CHUNK) {
  const end = Math.min(b + CHUNK - 1, head);
  const logs = await rpc('eth_getLogs', [{ fromBlock: '0x' + b.toString(16), toBlock: '0x' + end.toString(16), address: USDC, topics: [T0, null, TTO] }]);
  for (const lg of logs) {
    found.push({ tx: lg.transactionHash, block: parseInt(lg.blockNumber, 16), from: '0x' + lg.topics[1].slice(26), usdc: parseInt(lg.data, 16) / 1e6 });
  }
  if ((b - start) % 100000 === 0) console.log('...', b, `(${found.length} so far)`);
}
console.log('TOTAL incoming USDC transfers:', found.length);
const TEST_PRE = ['0x171d', '0x54e1', '0xf0c7'];
for (const f of found.sort((a, b2) => a.block - b2.block)) {
  const isTest = TEST_PRE.some(p => f.from.toLowerCase().startsWith(p));
  console.log(`${isTest ? 'TEST' : 'REAL'} | block ${f.block} | from ${f.from} | ${f.usdc} USDC | tx ${f.tx}`);
}
