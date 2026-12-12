#!/usr/bin/env python3.11
"""Sync tool #266 x402-quote-timeout-check into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-quote-timeout-check"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\n    "(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-wait-strategy-cost" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": {
                "max_timeout_seconds": "3196859",
                "quoted_amount_usd": "0.05",
                "signings_per_day": "20",
            },
            "inputSchema": {"type": "object", "properties": {"max_timeout_seconds": {"type": "string"}, "quoted_amount_usd": {"type": "string"}, "signings_per_day": {"type": "string"}}, "required": ["max_timeout_seconds", "quoted_amount_usd", "signings_per_day"]},
            "outputSchema": {"type": "object", "properties": {"verdict": {"type": "string"}, "window_days": {"type": "number"}, "committed_month_usd": {"type": "number"}}, "required": ["verdict", "window_days"]},
            "exampleOutput": {"verdict": "open_authorization", "window_days": 37.0007, "committed_month_usd": 30},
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
        "summary": "Sipiteno Quote Timeout Check",
        "description": desc,
        "parameters": [
            {"name": "max_timeout_seconds", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "quoted_amount_usd", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "signings_per_day", "in": "query", "required": True, "schema": {"type": "string"}},
        ],
        "responses": {"200": {"description": "result"}, "402": {"description": "payment required"}},
    }
})
raw_oa = open(oa_path).read()
indent_oa = 2 if re.match(r'^\{\n  "', raw_oa) else 4
with open(oa_path, "w") as f:
    json.dump(oa, f, indent=indent_oa)
    f.write("\n")

line = f"- [Sipiteno Quote Timeout Check]({url}) - grades the 402 quote's maxTimeoutSeconds before your agent signs: short_lived up to 15 min, extended_window up to 24 h, open_authorization beyond (market: 1.8% of 90,879 listed quotes ask for more than a day, longest 37 days). $0.002 per call on Base."

for p in (f"{H}/llms.txt", f"{H}/public/llms.txt"):
    txt = open(p).read()
    if url not in txt:
        txt = txt.rstrip("\n") + "\n" + line + "\n"
        open(p, "w").write(txt)

n = len(wk["resources"])
print(f"synced {slug}: wk resources {n}, openapi paths {len(oa['paths'])}")
