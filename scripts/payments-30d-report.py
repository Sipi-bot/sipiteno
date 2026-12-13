#!/usr/bin/env python3
"""30-day per-endpoint payment report: decrypts MONTHLY_AGGS_TOKEN from the
vault, calls /api/x402/_monthly-aggs, prints aggregates only."""
import json, os, sys
from cryptography.fernet import Fernet

key = open(os.path.expanduser('/Users/sipi/portfolio/config/.vault_key'), 'rb').read()
vault = json.load(open(os.path.expanduser('/Users/sipi/portfolio/config/vault_local.json')))
enc = vault['sipiteno:MONTHLY_AGGS_TOKEN']['value_encrypted']
token = Fernet(key).decrypt(enc.encode()).decode()

import urllib.request
req = urllib.request.Request('https://sipiteno.com/api/x402/monthly-aggs', headers={'Authorization': 'Bearer ' + token})
try:
    d = json.load(urllib.request.urlopen(req, timeout=60))
except Exception as e:
    print('FETCH FAILED:', e)
    sys.exit(1)

if not d.get('ok'):
    print('API error:', json.dumps(d)[:300])
    sys.exit(1)

t = d['totals']
print(f"WINDOW: {d['window_days']}d | routes: {t['routes']} | paid settled: {t['paid_settled_30d']} | unique payers: {t['unique_payers_30d']} | revenue: ${t['revenue_usdc_30d']}")
print()
rows = []
for route, a in d['routes'].items():
    rows.append((route, a['calls_30d'], a['paid_settled_30d'], a['unique_payers_30d'], a['repeat_payers_30d'], a['revenue_usdc_30d']))
rows.sort(key=lambda r: (-r[2], -r[5], r[0]))
print(f"{'route':52} {'calls':>6} {'paid':>5} {'payrs':>5} {'rep':>5} {'usdc':>8}")
for r in rows:
    print(f"{r[0][:52]:52} {r[1]:>6} {r[2]:>5} {r[3]:>5} {r[4]:>5} {r[5]:>8}")
print()
paid_routes = [r for r in rows if r[2] > 0]
zero = [r for r in rows if r[2] == 0]
print('KEEP (external paid settles):', len(paid_routes))
print('ZERO paid settles in 30d (close candidates, preview-only tools excluded):', len(zero))
if zero:
    print('zero-paid sample:', ', '.join(r[0].replace('/api/x402/', '') for r in zero[:25]))
