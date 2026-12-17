#!/usr/bin/env python3
"""Live sweep: every route in /.well-known/x402 -> expect 402, decoded
PAYMENT-REQUIRED <= 2048 bytes, WWW-Authenticate <= 2048 bytes."""
import concurrent.futures, urllib.request, urllib.error, base64, sys, json

paths = [l.strip() for l in open('/tmp/routes.txt') if l.strip()]

def check(p):
    try:
        req = urllib.request.Request('https://sipiteno.com' + p)
        try:
            r = urllib.request.urlopen(req, timeout=25)
            return (p, r.status, 0, 0, 'NO-402')
        except urllib.error.HTTPError as e:
            pr = e.headers.get('payment-required') or ''
            wa = e.headers.get('www-authenticate') or ''
            pr_len = len(base64.b64decode(pr)) if pr else 0
            return (p, e.code, pr_len, len(wa), '')
    except Exception as ex:
        return (p, 0, 0, 0, str(ex)[:60])

over, bad, mx, wa_mx = [], [], 0, 0
with concurrent.futures.ThreadPoolExecutor(24) as ex:
    for p, code, pr_len, wa_len, err in ex.map(check, paths):
        mx = max(mx, pr_len)
        wa_mx = max(wa_mx, wa_len)
        if code == 0:
            bad.append((p, err))
        elif code == 402 and pr_len > 2048:
            over.append((p, pr_len, wa_len))
        elif code == 200:
            bad.append((p, 'returned 200 (unexpected free call)'))
        elif code not in (402,):
            bad.append((p, 'HTTP %d' % code))

print(json.dumps({
    "total": len(paths),
    "errors": len(bad),
    "over_2048": len(over),
    "max_pr": mx,
    "max_wa": wa_mx,
    "over_sample": over[:6],
    "bad_sample": bad[:6],
}))
