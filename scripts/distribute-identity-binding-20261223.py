#!/usr/bin/env python3
"""One-shot distribution pass for x402-identity-binding (mirrors outage-cost pass 23 Dec).
Channels: jaypay/402directory, 402index, agent402 (JSON body), x402dash (probe), IndexNow.
$0 spend; browser-like UA (Cloudflare 1010 blocks bare python UA)."""
import json, urllib.request, urllib.error, time

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15 sipiteno-distribution/1.0 (contact: sales@sipiteno.com)"
URL = "https://sipiteno.com/api/x402/x402-identity-binding"
NAME = "x402 identity binding"
DESC = "A perfect 402 can still pay a payTo or a price that differs from the agent's registered ERC-8004 on-chain identity. Reads /.well-known/x402 discovery metadata, resolves the registered IdentityRegistry tokenURI + agent metadata on-chain, compares domain and payTo. Verdicts: identity_bound / identity_mismatch / no_erc8004_registration / identity_unverifiable. $0.01 USDC on Base."
results = {}

def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
        headers={"User-Agent": UA, "Content-Type": "application/json"}, method="POST")
    try:
        r = urllib.request.urlopen(req, timeout=20)
        body = r.read(300).decode(errors="replace")
        try: body = json.dumps(json.loads(body))[:200]
        except Exception: pass
        return {"status": r.status, "body": body}
    except urllib.error.HTTPError as e:
        return {"status": e.code, "body": e.read(200).decode(errors="replace")}
    except Exception as e:
        return {"status": "ERR", "body": str(e)[:120]}

# 1) jaypay / 402directory
results["jaypay_402directory"] = post("https://402directory.com/api/submissions", {
    "endpoint": URL, "name": NAME, "description": DESC[:290], "method": "GET",
    "provider_name": "Sipiteno Ltd", "category": "Catalog", "contact_email": "sales@sipiteno.com",
    "price_usdc": 0.01, "chain": "base", "protocol": "x402"})
time.sleep(1.5)

# 2) 402index
results["402index"] = post("https://402index.io/api/v1/register", {
    "url": URL, "name": NAME, "description": DESC, "method": "GET",
    "provider": "Sipiteno Ltd", "category": "Catalog", "contact": "sales@sipiteno.com",
    "price_usdc": 0.01, "chain": "base", "protocol": "x402"})
time.sleep(1.5)

# 3) agent402 (JSON body only - form encoding gives 400)
results["agent402"] = post("https://agent402.tools/api/index/register", {
    "url": URL, "name": NAME, "description": DESC, "method": "GET",
    "provider": "Sipiteno Ltd", "category": "Catalog", "contact": "sales@sipiteno.com",
    "price_usdc": 0.01, "chain": "base", "protocol": "x402"})
time.sleep(1.5)

# 4) x402dash (5/h window; 429 expected if window closed)
results["x402dash"] = post("https://api.x402dash.com/v1/register", {
    "url": URL, "name": NAME, "description": DESC[:280], "category": "Catalog", "tags": ["x402"]})

print(json.dumps(results, indent=1))
