import { readFileSync, writeFileSync, writeSync } from 'fs';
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
const manifest = JSON.parse(readFileSync('/Users/sipi/sipiteno/public/.well-known/x402', 'utf8'));
const MISSING = ["x402-word-frequency", "x402-sentences", "x402-url-parse", "x402-byte-size", "x402-text-extract", "x402-rot-shift", "x402-text-stats", "x402-text-wrap", "x402-list-format", "x402-toml-json", "x402-card-validate", "x402-date-math", "x402-grammar-count", "x402-geo-distance", "x402-percent", "x402-filename-clean", "x402-jwt-decode", "x402-mac-info", "x402-duration-format", "x402-html-escape", "x402-md-table", "x402-niche-audit", "x402-listing-quality", "x402-color-contrast", "x402-utm-builder", "x402-pay-decode", "company-enrich", "csv-preflight", "gas-cost-estimate", "source-search", "x402-bill-audit", "x402-bulk-probe", "x402-bulk-quote", "x402-buy-advisor", "x402-catalog-stats", "x402-compat-check", "x402-facilitator-check", "x402-latency-probe", "x402-manifest-diff", "x402-manifest-forge", "x402-market-pulse", "x402-niche-scanner", "x402-price-check", "x402-price-forge", "x402-price-rank", "x402-revenue-scan", "x402-seller-compare", "x402-seller-dashboard", "x402-seller-health", "x402-seller-score", "x402-settle-verify", "x402-sla-probe", "x402-spend-forecast", "x402-spend-scan", "x402-store-check", "x402-tool-finder", "x402-tx-audit", "x402-text-case", "x402-csv-transpose", "x402-strip-html", "x402-time-ago", "x402-num-abbreviate", "x402-sort-lines", "x402-line-numbers", "x402-url-encode", "x402-ini-json", "x402-plist-json", "x402-env-parse", "x402-timestamp-convert", "x402-soundex", "x402-reading-time", "x402-extract-emails", "x402-color-convert", "x402-password-strength", "x402-extract-phones", "x402-extract-domains", "x402-parse-name", "x402-strip-accents", "x402-normalize-whitespace", "x402-alphabet-index", "x402-extract-ips", "x402-country-codes", "x402-extract-nums", "x402-strip-markdown", "x402-url-resolve", "x402-extract-times", "x402-extract-money", "x402-iso-week", "x402-extract-macs", "x402-fiscal-quarter", "x402-extract-cashtags", "x402-extract-hex-colors", "x402-extract-rgb-colors", "x402-extract-timezones", "x402-extract-ports", "x402-extract-measurements", "x402-extract-md-links", "x402-extract-handles", "x402-extract-emojis", "x402-extract-code-blocks", "x402-extract-uuids", "x402-extract-roman-numerals", "x402-number-words", "x402-extract-quotes", "x402-extract-file-paths", "x402-extract-temperatures", "x402-extract-versions", "x402-extract-palindromes", "x402-extract-hashtags", "x402-extract-acronyms", "x402-extract-coordinates", "x402-extract-distances", "x402-extract-volumes", "x402-extract-speeds", "x402-extract-fractions", "x402-extract-elevations", "x402-extract-bearings", "x402-extract-dimensions"];
const bySlug = Object.fromEntries(manifest.resources.map((r) => [r.url.split('/').pop(), r]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ts = () => new Date(Date.now()).toISOString().slice(11, 19);
const log = (...a) => writeSync(1, a.join(' ') + '\n');
const results = {};
await sleep(30 * 1000); // short stagger on restart
for (const slug of MISSING) {
  const r = bySlug[slug];
  if (!r) { log(ts(), slug, 'NOT IN MANIFEST'); continue; }
  const price = Number(r.accepts?.[0]?.maxAmountRequired || 0) / 1e6;
  const shortDesc = (r.description || '').replace(/\s+/g, ' ').slice(0, 400);
  const body = {
    name: 'Sipiteno ' + slug.replace(/^x402-/, 'x402 ').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace('X402', 'x402'),
    description: shortDesc,
    endpoint_url: r.url,
    price_amount: price,
    price_currency: 'USDC',
    chains: ['base'],
    category: slug.startsWith('x402-') || ['crypto-price','trending-coins','base-tx','gas-fees','stablecoin-peg','defi-yields','swap-quote','bridge-quote','erc20-allowance','portfolio-value','invoice-usdc','payment-qr','payment-proof','wallet-multicall'].includes(slug) ? 'Finance' : (['vat-check','iban-check','invoice-usdc','uk-officers-psc','grants-search'].includes(slug) ? 'Business' : 'Utilities'),
    submitter_email: 'sales@sipiteno.com',
  };
  try {
    const to = AbortSignal.timeout(30000);
    let res = await fetch('https://nohumans.directory/v1/listings', { method: 'POST', headers: UA, body: JSON.stringify(body), signal: to });
    if (res.status === 402) {
      const pr = http.getPaymentRequiredResponse((n) => res.headers.get(n), await res.json());
      const payload = await http.createPaymentPayload(pr);
      res = await fetch('https://nohumans.directory/v1/listings', { method: 'POST', headers: { ...UA, ...http.encodePaymentSignatureHeader(payload) }, body: JSON.stringify(body), signal: to });
    }
    const j = await res.json().catch(() => ({}));
    log(ts(), slug, '=>', res.status, j.id || '', j.error || j.status || '');
    if (res.status === 429) await sleep(600000);
    if (j.id) { results[slug] = { id: j.id, claim_token: j.claim_token || null }; writeFileSync('/Users/sipi/.hermes/state/nohumans_nh6_submissions.json', JSON.stringify(results, null, 1)); }
  } catch (e) { log(ts(), slug, 'ERR', String(e).slice(0, 60)); }
  await sleep(720000);
}
writeFileSync('/Users/sipi/.hermes/state/nohumans_nh6_submissions.json', JSON.stringify(results, null, 1));
execSync('rm -f /tmp/x402_pk.env');
log('NH6 done:', Object.keys(results).length, 'submissions');
