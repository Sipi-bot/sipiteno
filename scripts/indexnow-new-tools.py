#!/usr/bin/env python3
"""IndexNow re-ping: the 3 new tool pages + the Dec digest page."""
import json, urllib.request

KEY = "36c569de4e73c7f56a67fa365be2f95f"
urls = [
    "https://sipiteno.com/x402-tools/x402-settlement-survival",
    "https://sipiteno.com/x402-tools/x402-shibarium-rail-fit",
    "https://sipiteno.com/x402-tools/x402-catalog-shortlist",
    "https://sipiteno.com/agentic-economy-news-2026-12",
]
body = json.dumps({
    "host": "sipiteno.com",
    "key": KEY,
    "keyLocation": "https://sipiteno.com/%s.txt" % KEY,
    "urlList": urls,
})
req = urllib.request.Request(
    "https://api.indexnow.org/indexnow",
    data=body.encode(),
    headers={"Content-Type": "application/json; charset=utf-8"},
    method="POST",
)
r = urllib.request.urlopen(req, timeout=30)
print("IndexNow:", r.status)
