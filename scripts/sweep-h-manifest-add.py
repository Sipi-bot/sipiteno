#!/usr/bin/env python3
"""Add the 2 sweep-h tool entries to public/.well-known/x402 and
public/.well-known/x402.json, mirroring the xdc entry shape."""
import json, pathlib, re

SLUGS = [
    ("x402-sui-rail-fit", 2000),
    ("x402-agentic-checkout-fit", 2000),
]

def tool_desc(slug):
    src = pathlib.Path(f"api/_lib/x402tools/{slug}.mjs").read_text()
    m = re.search(r'description: "((?:[^"\\]|\\.)*)"', src)
    assert m, f"description not found in {slug}"
    return m.group(1)

entry = None
d = json.load(open("public/.well-known/x402"))
for r in d["resources"]:
    if r["url"].endswith("x402-xdc-rail-fit"):
        entry = r
        break
assert entry, "xdc entry not found"

added = 0
for fname in ["public/.well-known/x402", "public/.well-known/x402.json"]:
    p = pathlib.Path(fname)
    doc = json.loads(p.read_text())
    urls = {r["url"] for r in doc["resources"]}
    for slug, atomic in SLUGS:
        url = f"https://sipiteno.com/api/x402/{slug}"
        if url in urls:
            continue
        desc = tool_desc(slug)
        new = dict(entry)
        new["url"] = url
        new["description"] = desc
        for acc in new.get("accepts", []):
            if "amount" in acc:
                acc["amount"] = str(atomic)
            if "maxAmountRequired" in acc:
                acc["maxAmountRequired"] = str(atomic)
        if "priceUsd" in new:
            new["priceUsd"] = atomic / 1e6
        doc["resources"].append(new)
        added += 1
    p.write_text(json.dumps(doc, indent=1) + "\n")
    print(fname, "resources:", len(doc["resources"]))
print("added:", added)
