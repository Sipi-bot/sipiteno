// Local check: sign a quote with the AWS quote key, then verify the JWT
// against our public JWKS (the same check AWS Marketplace will run).
import { LocalQuoteSigner } from '@aws/fiat-extension-for-x402';
import { readFileSync } from 'fs';
import { createPublicKey, verify as cryptoVerify } from 'crypto';

const pemPath = process.env.HOME + '/.keys/aws-quote-signing.pem';
const signer = LocalQuoteSigner.fromPem(readFileSync(pemPath), { kid: 'quote-signing-key-1', serviceUrl: 'https://sipiteno.com' });
const now = Math.floor(Date.now() / 1000);
const token = await signer.signQuote({
  iss: 'https://sipiteno.com', aud: 'aws:marketplace', iat: now, exp: now + 300,
  jti: crypto.randomUUID(), price: { amount: '0.01', currency: 'USD' },
  scheme: 'exact', network: 'aws:base', payTo: 'prod-pending', reference: 'refund-sla',
  settlement: { product_id: 'prod-pending' }, description: 'test', dimensions: { calls: 1 },
});
const [h, p, s] = token.split('.');
const header = JSON.parse(Buffer.from(h, 'base64url').toString());
const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
console.log('alg:', header.alg, '| kid:', header.kid);
console.log('claims ok:', claims.iss === 'https://sipiteno.com' && claims.aud === 'aws:marketplace' && claims.scheme === 'exact' && claims.network === 'aws:base');
console.log('price:', JSON.stringify(claims.price), '| settlement:', JSON.stringify(claims.settlement));
// verify signature against our JWKS
const jwks = JSON.parse(readFileSync(process.cwd() + '/public/.well-known/jwks.json', 'utf8'));
const jwk = jwks.keys.find(k => k.kid === header.kid);
const pub = createPublicKey({ key: jwk, format: 'jwk' });
const ok = cryptoVerify('sha384', Buffer.from(h + '.' + p), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
console.log('signature verifies vs JWKS:', ok);
