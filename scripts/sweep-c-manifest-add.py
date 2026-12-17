#!/usr/bin/env python3
"""Add the 3 sweep-c tool entries to public/.well-known/x402 and
public/.well-known/x402.json, mirroring the shibarium entry shape."""
import json, pathlib

SLUGS = [
    ("x402-payer-quality-classifier", "x402PayerQualityClassifierTool", 2000),
    ("x402-xdc-rail-fit", "x402XdcRailFitTool", 2000),
    ("x402-personal-agent-opt", "x402PersonalAgentOptTool", 3000),
]

def tool_meta(slug, export, atomic):
    src = pathlib.Path(f"api/_lib/x402tools/{slug}.mjs").read_text()
    import re
    desc = re.search(r'description: "((?:[^"\\]|\\.)*)"', src).group(1)
    return desc, atomic / 1e6

entry = None
d = json.load(open("public/.well-known/x402"))
for r in d["resources"]:
    if r["url"].endswith("x402-shibarium-rail-fit"):
        entry = r
        break
assert entry, "shibarium entry not found"
print("shape keys:", list(entry.keys()))

added = 0
for fname in ["public/.well-known/x402", "public/.well-known/x402.json"]:
    p = pathlib.Path(fname)
    doc = json.loads(p.read_text())
    urls = {r["url"] for r in doc["resources"]}
    for slug, export, atomic in SLUGS:
        url = f"https://sipiteno.com/api/x402/{slug}"
        if url in urls:
            continue
        desc, price = tool_meta(slug, export, atomic)
        new = dict(entry)  # copy shape (mimeType, accepts, etc.)
        new["url"] = url
        new["description"] = desc
        # mirror any price fields the shape carries
        for acc in new.get("accepts", []):
            if "amount" in acc:
                acc["amount"] = str(atomic)
            if "maxAmountRequired" in acc:
                acc["maxAmountRequired"] = str(atomic)
        if "priceUsd" in new:
            new["priceUsd"] = price
        doc["resources"].append(new)
        added += 1
    p.write_text(json.dumps(doc, indent=1) + "\n")
    print(fname, "->", len(doc["resources"]), "resources")

print("added:", added)
