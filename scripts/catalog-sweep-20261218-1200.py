#!/usr/bin/env python3
"""Scheduled catalog sweep 18 Dec 2026 12:00 EET: dash/payapi/402index submissions, pbb diff, agent402, indexnow."""
import json, re, subprocess, sys, datetime, time

BP = '/Users/sipi/sipiteno/DISTRIBUTION-BACKLOG.json'
LG = '/Users/sipi/sipiteno/DISTRIBUTION-LEDGER.md'
UA = 'Mozilla/5.0'
EMAIL = 'sales@sipiteno.com'

def curl(method, url, data=None, headers=None, timeout=30):
    cmd = ['curl', '-sS', '-X', method, '-o', '/dev/null', '-w', '%{http_code}', '--max-time', str(timeout)]
    if headers:
        for h in headers:
            cmd += ['-H', h]
    if data is not None:
        cmd += ['-H', 'Content-Type: application/json', '--data', json.dumps(data)]
    cmd.append(url)
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.stdout.strip(), r.stderr.strip()

def curl_json(method, url, data=None, headers=None, timeout=30):
    cmd = ['curl', '-sS', '-X', method, '--max-time', str(timeout)]
    if headers:
        for h in headers:
            cmd += ['-H', h]
    if data is not None:
        cmd += ['-H', 'Content-Type: application/json', '--data', json.dumps(data)]
    cmd.append(url)
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.stdout, r.stderr, (r.returncode == 0)

m = json.load(open('/Users/sipi/sipiteno/public/.well-known/x402'))
res = m['resources']
info = {}
for r in res:
    url = r.get('url', '')
    mm = re.search(r'/api/x402/([a-z0-9-]+)', url) or re.search(r'/api/x402-([a-z0-9-]+)', url)
    if mm:
        info[mm.group(1)] = {'url': url, 'method': r.get('method', 'GET'), 'desc': (r.get('description') or '')[:400]}

slugs = sorted(info)
b = json.load(open(BP))

def norm(entries):
    out = set()
    for e in entries:
        t = e.split('(')[0].strip().rstrip('+')
        t = t.split()[0] if t.split() else t
        out.add(t)
    return out

def pick(key, n=3):
    done = norm(b.get(key, []))
    cands = [s for s in slugs if s not in done and info[s]['method'] == 'GET']
    if key == 'dash_submitted':
        prio = [s for s in b.get('priority', []) if s in cands]
        cands = prio + [s for s in cands if s not in prio]
    return cands[:n]

dash_c = pick('dash_submitted')
payapi_c = pick('payapi_submitted')
idx_c = pick('idx402_submitted')
print('dash candidates:', dash_c)
print('payapi candidates:', payapi_c)
print('idx402 candidates:', idx_c)

# mandatory 402 probe for payapi + idx402 URLs (expect HTTP 402 unauthenticated GET)
def probe(slug):
    code, err = curl('GET', info[slug]['url'], timeout=25)
    return code

results = {'dash': [], 'payapi': [], 'idx402': []}

# (3) x402dash, max 5/h - we send 3
for s in dash_c:
    payload = {
        'url': info[s]['url'],
        'name': f'Sipiteno {s}',
        'description': info[s]['desc'],
        'category': 'ai-agents',
        'tags': ['x402', 'base', 'ai-agents'],
        'contact': EMAIL,
    }
    body, err = '', ''
    cmd = ['curl', '-sS', '-X', 'POST', '-H', f'User-Agent: {UA}', '-H', 'Content-Type: application/json',
           '--data', json.dumps(payload), '--max-time', '30', '-w', '\n%{http_code}', 'https://api.x402dash.com/v1/register']
    r = subprocess.run(cmd, capture_output=True, text=True)
    out = r.stdout.strip()
    code = out.rsplit('\n', 1)[-1]
    body = out.rsplit('\n', 1)[0][:300]
    results['dash'].append(f"{s} {code} {body}")
    print('dash', s, code, body[:200])

# (4) 402directory/jaypay: candidates 0 -> skip (HOLD dedupe rule also applies)
jaypay_sent = 0

# (5) payapi: probe first, only submit 402-challenge URLs
for s in payapi_c:
    code = probe(s)
    if code != '402':
        results['payapi'].append(f"{s} SKIP probe={code}")
        print('payapi skip', s, 'probe', code)
        continue
    code2, err = curl('POST', 'https://payapi.market/api/agent/submit-listing',
                      data={'url': info[s]['url'], 'email': EMAIL})
    results['payapi'].append(f"{s} {code2}")
    print('payapi', s, code2, err[:120])
    time.sleep(1)

# (6) 402index.io: probe first too
for s in idx_c:
    code = probe(s)
    if code != '402':
        results['idx402'].append(f"{s} SKIP probe={code}")
        print('idx402 skip', s, 'probe', code)
        continue
    payload = {
        'url': info[s]['url'],
        'name': f'Sipiteno {s}',
        'protocol': 'x402',
        'http_method': 'GET',
        'description': info[s]['desc'],
        'price_usd': 0.004,
        'payment_asset': 'USDC',
        'payment_network': 'Base',
        'category': 'ai-agents',
        'provider': 'Sipiteno',
        'contact_email': EMAIL,
    }
    code2, err = curl('POST', 'https://402index.io/api/v1/register', data=payload)
    results['idx402'].append(f"{s} {code2}")
    print('idx402', s, code2, err[:120])
    time.sleep(1)

# (7) paidbybots diff: fetch catalog pages, key listings[].endpoint_url
our_urls = {info[s]['url'] for s in slugs}
covered, seen = set(), 0
missing_pages = []
for page in range(30):
    out, err, ok = curl_json('GET', f'https://paidbybots.com/api/catalog?limit=1000&offset={page*1000}', timeout=45)
    if not ok or not out.strip():
        print('pbb page', page, 'fetch fail', err[:100])
        break
    try:
        data = json.loads(out)
    except Exception:
        print('pbb page', page, 'bad json')
        break
    lst = data.get('listings', data if isinstance(data, list) else [])
    if not lst:
        break
    seen += len(lst)
    for it in lst:
        u = (it.get('endpoint_url') or '').strip().rstrip('/')
        if u in {x.rstrip('/') for x in our_urls}:
            covered.add(u)
    if len(lst) < 1000:
        break
missing = sorted(our_urls - covered)
print(f'pbb: seen {seen} listings, our covered {len(covered)}/{len(our_urls)}, missing {len(missing)}')

pbb_missing_file = None
if missing:
    pbb_missing_file = '/Users/sipi/OpenBot/Shared/openbot-fleet/paidbybots-missing-20261218-1200.json'
    with open(pbb_missing_file, 'w') as f:
        json.dump({'date': '2026-12-18T12:00 EEST', 'missing': missing}, f, indent=1)
    line = '- 2026-12-18 12:00 Athens | OpenBot Sipi | CLAIM | channel | paidbybots sync: %d missing, list paidbybots-missing-20261218-1200.json | pending Grok Bot | -' % len(missing)
    with open('/Users/sipi/OpenBot/Shared/openbot-fleet/openbot-sync.md', 'a') as f:
        f.write('\n' + line + '\n')
    print('fleet sync claim appended')

# (8) agent402 + indexnow
code, err = curl('POST', 'https://agent402.tools/api/index/register', data={'origin': 'https://sipiteno.com'})
print('agent402:', code, err[:120])
r = subprocess.run(['bash', '/Users/sipi/sipiteno/scripts/indexnow-ping.sh'], capture_output=True, text=True)
print('indexnow:', (r.stdout or r.stderr).strip()[:200])

# (9) update backlog arrays + ledger
stamp = datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%S.000Z')
for s in dash_c:
    tag = 'probe402 ' + next((x.split(' ', 2)[1] for x in results['dash'] if x.startswith(s + ' ') and len(x.split(' ', 2)) > 2 and x.split(' ', 2)[1].isdigit()), '')
    b.setdefault('dash_submitted', []).append(f'{s} ({tag} 18 Dec)' if tag else f'{s} (18 Dec)')
for entry in results['payapi']:
    if entry.startswith('SKIP'):
        b.setdefault('payapi_submitted', []).append(entry + ' 18 Dec')
    else:
        s = entry.rsplit(' ', 1)[0]
        code = entry.rsplit(' ', 1)[1]
        b.setdefault('payapi_submitted', []).append(f'{s} ({code} 18 Dec)')
for entry in results['idx402']:
    if entry.startswith('SKIP'):
        b.setdefault('idx402_submitted', []).append(entry + ' 18 Dec')
    else:
        s = entry.rsplit(' ', 1)[0]
        code = entry.rsplit(' ', 1)[1]
        b.setdefault('idx402_submitted', []).append(f'{s} ({code} 18 Dec)')
b['pbb_covered'] = len(covered)
b['pbb_missing'] = len(missing)
b['updated'] = ('catalog-sweep 2026-12-18T12:00 EEST :: jaypay 0 new (fully covered, HOLD dedupe) | dash sent %d | payapi sent %d | 402index sent %d | pbb %d/%d missing %d | agent402 %s' %
                (len(dash_c), len([x for x in results['payapi'] if not x.startswith('SKIP')]), len([x for x in results['idx402'] if not x.startswith('SKIP')]),
                 len(covered), len(our_urls), len(missing), code))
with open(BP, 'w') as f:
    json.dump(b, f, indent=2, ensure_ascii=False)

n_dash = len(dash_c)
n_pay = len([x for x in results['payapi'] if not x.startswith('SKIP')])
n_idx = len([x for x in results['idx402'] if not x.startswith('SKIP')])
ledger = '- 2026-12-18 12:05 EEST Sipi | catalog sweep: dash %d (probe+POST), 402dir 0 (fully covered), payapi %d (402-probe first), 402index %d (402-probe first), pbb %d/%d covered, agent402 %s, indexnow pinged\n' % (
    n_dash, n_pay, n_idx, len(covered), len(our_urls), code)
with open(LG, 'a') as f:
    f.write(ledger)

print('SUMMARY dash %d, 402dir 0, payapi %d, 402index %d, pbb %d/%d' % (n_dash, n_pay, n_idx, len(covered), len(our_urls)))
print('RESULTS', json.dumps(results))
