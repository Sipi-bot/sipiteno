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
const st = JSON.parse(readFileSync('/Users/sipi/.hermes/state/nohumans_singles_20261211.json', 'utf8'));
const listingId = st['x402-extract-dates'].id;
const tok = st['x402-extract-dates'].claim_token;
let res = await fetch(`https://api.nohumans.directory/v1/listings/${listingId}/owner-report`, { headers: { 'x-claim-token': tok }, signal: AbortSignal.timeout(30000) });
if (res.status === 402) {
  const pr = http.getPaymentRequiredResponse((n) => res.headers.get(n), await res.json());
  const amt = pr.accepts[0].amount || pr.accepts[0].maxAmountRequired;
  writeSync(1, 'challenge amount: ' + amt + ' payTo: ' + pr.accepts[0].payTo + '\n');
  const payload = await http.createPaymentPayload(pr);
  res = await fetch(`https://api.nohumans.directory/v1/listings/${listingId}/owner-report`, { headers: { 'x-claim-token': tok, ...http.encodePaymentSignatureHeader(payload) }, signal: AbortSignal.timeout(60000) });
}
const txt = await res.text();
writeFileSync('/tmp/nh-report.json', txt);
writeSync(1, 'report: ' + res.status + ' bytes=' + txt.length + '\n');
try { unlinkSync('/tmp/x402_pk.env'); } catch {}
