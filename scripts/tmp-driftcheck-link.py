"""Create/reuse recurring payment link: Sipiteno x402 Monthly Drift Check, $49/mo USD.
Per stripe-api-operations skill: vault key in memory, account gate, find-or-create, readback."""
import sys, json, urllib.parse, urllib.request
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from cryptography.fernet import Fernet

vault = json.load(open('/Users/sipi/portfolio/config/vault_local.json'))
fkey = open('/Users/sipi/portfolio/config/.vault_key').read().strip()
key = Fernet(fkey.encode()).decrypt(vault['global:STRIPE_SECRET_KEY']['value_encrypted']).decode()
if not key.startswith('sk_'):
    print('ABORT: key shape unexpected'); sys.exit(1)

HDRS = {'Authorization': 'Bearer ' + key, 'User-Agent': 'Mozilla/5.0 (Macintosh) Chrome/126.0'}
BASE = 'https://api.stripe.com/v1'

def req(method, path, data=None, params=None):
    url = BASE + path + (('?' + urllib.parse.urlencode(params, doseq=True)) if params and method == 'GET' else '')
    body = urllib.parse.urlencode(data, doseq=True).encode() if (data and method != 'GET') else None
    r = urllib.request.Request(url, data=body, headers=HDRS, method=method)
    with urllib.request.urlopen(r, timeout=30) as resp:
        return json.loads(resp.read().decode())

acct = req('GET', '/accounts/self')
if acct.get('id') != 'acct_1INmB5CwGoUDklRe':
    print('ABORT: account mismatch', acct.get('id')); sys.exit(1)
print('account gate ok:', acct.get('id'))

NAME = 'Sipiteno x402 Monthly Drift Check'
AMOUNT, CURRENCY = 4900, 'usd'

# find-or-create product
prods = req('GET', '/products', params={'active': 'true', 'limit': 100})
prod = next((p for p in prods.get('data', []) if p.get('name') == NAME), None)
if not prod:
    prod = req('POST', '/products', data={'name': NAME, 'description': 'Monthly drift check for x402/MCP surfaces: discovery uptime, tool-count drift, 402 challenge integrity, sample previews, schema and price changes. Scored report with fixes.'})
print('product:', prod['id'])

# find-or-create recurring price
prices = req('GET', '/prices', params={'product': prod['id'], 'active': 'true', 'limit': 100})
price = next((p for p in prices.get('data', []) if p.get('currency') == CURRENCY and p.get('unit_amount') == AMOUNT
              and p.get('type') == 'recurring' and (p.get('recurring') or {}).get('interval') == 'month'), None)
if not price:
    price = req('POST', '/prices', data={'product': prod['id'], 'currency': CURRENCY, 'unit_amount': AMOUNT, 'recurring[interval]': 'month'})
print('price:', price['id'], price.get('type'), (price.get('recurring') or {}).get('interval'))

# find-or-create payment link
links = req('GET', '/payment_links', params={'active': 'true', 'limit': 100, 'expand[]': ['data.line_items']})
link = None
for l in links.get('data', []):
    for li in (l.get('line_items') or {}).get('data', []):
        if (li.get('price') or {}).get('id') == price['id']:
            link = l; break
    if link: break
if not link:
    link = req('POST', '/payment_links', data={'line_items[0][price]': price['id'], 'line_items[0][quantity]': 1, 'allow_promotion_codes': 'true'})
print('link id:', link['id'])

# readback
rb = req('GET', '/payment_links/' + link['id'])
li_resp = req('GET', '/payment_links/' + link['id'] + '/line_items', params={'expand[]': ['data.price']})
li = li_resp.get('data', [])[0]
p = li.get('price') or {}
assert rb.get('active') is True, 'link inactive'
assert p.get('livemode') is True, 'NOT livemode'
assert p.get('unit_amount') == AMOUNT and p.get('currency') == CURRENCY
assert p.get('type') == 'recurring' and (p.get('recurring') or {}).get('interval') == 'month'
assert rb.get('allow_promotion_codes') is True, 'promo flag missing'
print('URL:', rb['url'])
