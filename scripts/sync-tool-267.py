#!/usr/bin/env python3.11
"""Sync tool #267 x402-price-band-fit into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-price-band-fit"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\n    "(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-quote-timeout-check" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": {
                "current_price_usd": "0.002",
                "calls_per_day": "50",
            },
            "inputSchema": {"type": "object", "properties": {"current_price_usd": {"type": "string"}, "calls_per_day": {"type": "string"}}, "required": ["current_price_usd", "calls_per_day"]},
            "outputSchema": {"type": "object", "properties": {"verdict": {"type": "string"}, "band": {"type": "string"}, "revenue_month_usd": {"type": "number"}}, "required": ["verdict", "band"]},
            "exampleOutput": {"verdict": "raise_band", "band": "micro", "revenue_month_usd": 3},
        },
    })
raw = open(wk_path).read()
indent = 2 if re.match(r'^\{\n  "', raw) else 4
with open(wk_path, "w") as f:
    json.dump(wk, f, indent=indent)
    f.write("\n")

oa_path = f"{H}/public/openapi.json"
oa = json.load(open(oa_path))
oa["paths"].setdefault(f"/api/x402/{slug}", {
    "get": {
        "summary": "Sipiteno Price Band Fit",
        "description": desc,
        "parameters": [
            {"name": "current_price_usd", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "calls_per_day", "in": "query", "required": True, "schema": {"type": "string"}},
        ],
        "responses": {"200": {"description": "result"}, "402": {"description": "payment required"}},
    }
})
raw_oa = open(oa_path).read()
indent_oa = 2 if re.match(r'^\{\n  "', raw_oa) else 4
with open(oa_path, "w") as f:
    json.dump(oa, f, indent=indent_oa)
    f.write("\n")

line = f"- [Sipiteno Price Band Fit]({url}) - which x402 price band actually earns? 12 Dec 2026 snapshot: micro listings averaged $0.25 over 30 days vs $3.91 in the cheap band, and every band still got paid, so higher prices did not cost traffic. Compares your revenue with your band's average, verdicts raise_band / hold / premium_watch. $0.002 per call on Base."

for p in (f"{H}/llms.txt", f"{H}/public/llms.txt"):
    txt = open(p).read()
    if url not in txt:
        txt = txt.rstrip("\n") + "\n" + line + "\n"
        open(p, "w").write(txt)

n = len(wk["resources"])
print(f"synced {slug}: wk resources {n}, openapi paths {len(oa['paths'])}")
