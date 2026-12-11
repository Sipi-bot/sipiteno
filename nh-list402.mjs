import { readFileSync, writeFileSync, writeSync, unlinkSync } from 'fs';
import { execSync } from 'child_process';
execSync('~/.local/bin/python3.11 -c "\nimport json\nfrom pathlib import Path\nfrom cryptography.fernet import Fernet\nf=Fernet(Path(\'/Users/sipi/portfolio/config/.vault_key\').read_text().strip())\nv=json.loads(Path(\'/Users/sipi/portfolio/config/vault_local.json\').read_text())\nPath(\'/tmp/x402_pk.env\').write_text(f.decrypt(v[\'global:X402_TEST_PRIVATE_KEY\'][\'value_encrypted\']).decode())\n"', { shell: '/bin/bash', stdio: 'pipe' });
const PK = readFileSync('/tmp/x402_pk.env', 'utf8').trim();
const { x402Client } = await import('@x402/core/client');
const { x402HTTPClient } = await import('@x402/core/http');
const { ExactEvmScheme } = await import('@x402/evm/exact/client');
const { privateKeyToAccount } = await import('viem/accounts');
const signer = privateKeyToAccount(PK);
const client = new x402Client().register('eip155:8453', new ExactEvmScheme(signer));
const http = new x402HTTPClient(client);
const UA = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' };
const r = { url: 'https://sipiteno.com/api/x402/list402', description: 'One call that makes your x402 endpoint listable: we preflight your host, verify you own it via a token file, then submit your service to the free catalogs that accept third-party registration. Fails without charging. $0.50 USDC on Base.' };
const body = {
  name: 'Sipiteno list402',
  description: r.description.slice(0, 400),
  endpoint_url: r.url,
  price_amount: 0.5,
  price_currency: 'USDC',
  chains: ['base'],
  category: 'Utilities',
  submitter_email: 'sales@sipiteno.com',
};
try {
  let res = await fetch('https://nohumans.directory/v1/listings', { method: 'POST', headers: UA, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (res.status === 402) {
    const pr = http.getPaymentRequiredResponse((n) => res.headers.get(n), await res.json());
    const payload = await http.createPaymentPayload(pr);
    res = await fetch('https://nohumans.directory/v1/listings', { method: 'POST', headers: { ...UA, ...http.encodePaymentSignatureHeader(payload) }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  }
  const txt = await res.text();
  writeSync(1, 'nh list402: ' + res.status + ' ' + txt.slice(0, 200) + '\n');
} finally {
  try { unlinkSync('/tmp/x402_pk.env'); } catch {}
}
