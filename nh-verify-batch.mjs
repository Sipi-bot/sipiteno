import { readFileSync, writeFileSync, writeSync, appendFileSync, unlinkSync } from 'fs';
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
const SLUGS = ["x402-morse-code", "x402-swift-bic", "x402-nato-alphabet", "x402-t9", "x402-slugify"];
const results = {};
for (const slug of SLUGS) {
  const v = st[slug];
  try {
    let res = await fetch(`https://api.nohumans.directory/v1/listings/${v.id}/verify-now`, { headers: { 'x-claim-token': v.claim_token }, signal: AbortSignal.timeout(30000) });
    if (res.status === 402) {
      const pr = http.getPaymentRequiredResponse((n) => res.headers.get(n), await res.json());
      const payload = await http.createPaymentPayload(pr);
      res = await fetch(`https://api.nohumans.directory/v1/listings/${v.id}/verify-now`, { headers: { 'x-claim-token': v.claim_token, ...http.encodePaymentSignatureHeader(payload) }, signal: AbortSignal.timeout(60000) });
    }
    const txt = await res.text();
    let j = {}; try { j = JSON.parse(txt); } catch {}
    results[slug] = { status: res.status, plan: j.plan || null, purchases: j.purchases, request_id: j.request_id };
    writeSync(1, `verify-now ${slug}: ${res.status} ${j.status || ''}\n`);
    if (res.status === 429) break;
    await new Promise((r) => setTimeout(r, 3000));
  } catch (e) { results[slug] = { error: String(e.message).slice(0, 80) }; }
}
appendFileSync('/Users/sipi/.hermes/state/nh_verify_now_20261211.jsonl', JSON.stringify({ ts: new Date().toISOString(), results }) + '\n');
try { unlinkSync('/tmp/x402_pk.env'); } catch {}
