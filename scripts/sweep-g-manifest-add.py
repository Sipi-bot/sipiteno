#!/usr/bin/env python3
"""Add the 3 sweep-g tool entries to public/.well-known/x402 and
public/.well-known/x402.json, mirroring the shibarium entry shape."""
import json, pathlib, re

SLUGS = [
    ("x402-billing-semantics-fit", 2000),
    ("x402-undercut-response-fit", 2000),
    ("x402-storefront-vs-domain-fit", 2000),
]

def desc_of(slug):
    src = pathlib.Path(f"api/_lib/x402tools/{slug}.mjs").read_text()
    return re.search(r'description: "((?:[^"\\]|\\.)*)"', src).group(1)

entry = next(r for r in json.load(open("public/.well-known/x402"))["resources"]
             if r["url"].endswith("x402-shibarium-rail-fit"))

for fname in ["public/.well-known/x402", "public/.well-known/x402.json"]:
    p = pathlib.Path(fname)
    doc = json.loads(p.read_text())
    urls = {r["url"] for r in doc["resources"]}
    for slug, atomic in SLUGS:
        url = f"https://sipiteno.com/api/x402/{slug}"
        if url in urls:
            continue
        new = dict(entry)
        new["url"] = url
        new["description"] = desc_of(slug)
        for acc in new.get("accepts", []):
            if "amount" in acc:
                acc["amount"] = str(atomic)
            if "maxAmountRequired" in acc:
                acc["maxAmountRequired"] = str(atomic)
        if "priceUsdc" in new:
            new["priceUsdc"] = atomic
        doc["resources"].append(new)
    p.write_text(json.dumps(doc, indent=1) + "\n")
    print(fname, "->", len(doc["resources"]))
