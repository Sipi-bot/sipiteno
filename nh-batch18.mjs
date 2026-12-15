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
const UA = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' };
const TOOLS = [{"slug": "x402-dns-lookup", "price": 0.002, "desc": "Live DNS records: A, AAAA, MX, TXT, NS, CNAME in one call, optional SPF extraction. $0.002 USDC on Base."}, {"slug": "x402-mercator", "price": 0.002, "desc": "Web Mercator: lat/lon to tile numbers and pixels at zoom 0-18, and back offline. $0.002 USDC on Base."}, {"slug": "x402-hash", "price": 0.002, "desc": "Hash any string with sha256, sha1 or md5, offline. $0.002 USDC on Base."}, {"slug": "x402-uuid-gen", "price": 0.002, "desc": "Generate UUID v4, v7 or nil, with uppercase and no-dash options. $0.002 USDC on Base."}, {"slug": "x402-barcode", "price": 0.002, "desc": "Validate and parse EAN-13, EAN-8, UPC-A and ISBN-13 barcodes, offline. $0.002 USDC on Base."}, {"slug": "x402-webhook-verify", "price": 0.002, "desc": "Verify Stripe, Shopify, GitHub and Slack webhook signatures offline. $0.002 USDC on Base."}, {"slug": "x402-secret-token", "price": 0.002, "desc": "Crypto-random tokens, ids and nonces: hex, base64url, dashed groups. $0.002 USDC on Base."}];
const tokens = {};
for (const t of TOOLS) {
  const body = {
    name: 'Sipiteno ' + t.slug.replace('x402-', '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    description: t.desc,
    endpoint_url: `https://sipiteno.com/api/x402/${t.slug}`,
    price_amount: t.price,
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
    let parsed = {};
    try { parsed = JSON.parse(txt); } catch {}
    tokens[t.slug] = { status: res.status, id: parsed.id || null, claim_token: parsed.claim_token || null };
    writeSync(1, `nh ${t.slug}: ${res.status}\n`);
    if (res.status === 429) break;
    await new Promise((r) => setTimeout(r, 2000));
  } catch (e) { tokens[t.slug] = { error: String(e.message).slice(0, 80) }; }
}
appendFileSync('/Users/sipi/.hermes/state/nohumans_claim_tokens_20261211.jsonl', JSON.stringify({ ts: new Date().toISOString(), tokens }) + '\n');
try { unlinkSync('/tmp/x402_pk.env'); } catch {}
