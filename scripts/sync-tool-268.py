#!/usr/bin/env python3
"""Sync tool #268 x402-description-quality into wk registry, openapi.json, llms.txt (root+public)."""
import json, re, sys
from pathlib import Path

H = Path.home() / "sipiteno"
SLUG = "x402-description-quality"
NAME = "x402-description-quality"
TOOL_NUM = 268

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and "resources" in wk else wk

# import the tool module to read its own metadata (single source of truth)
import subprocess, tempfile, os
node_script = f"""
import {{ descriptionQualityTool }} from '{H}/api/_lib/x402tools/x402-description-quality.mjs';
const t = descriptionQualityTool;
console.log(JSON.stringify({{ slug: t.slug, description: t.description, exampleQuery: t.exampleQuery, priceAtomic: t.priceAtomic }}));
"""
out = subprocess.run(["node", "--input-type=module", "-e", node_script], capture_output=True, text=True)
if out.returncode != 0:
    sys.exit(f"node import failed: {out.stderr[:400]}")
meta = json.loads(out.stdout)

desc = meta["description"]
assert len(desc) <= 500, f"description too long for wk: {len(desc)}"
assert SLUG in desc, "slug missing from description"

url = f"https://sipiteno.com/api/x402/{SLUG}"
entry = {"url": url, "description": desc, "methods": ["GET"], "category": "apis"}
existing = [r for r in res if r.get("url") == url]
if existing:
    existing[0].update(entry)
    action = "updated"
else:
    res.append(entry)
    action = "added"
json.dump(wk, open(wk_path, "w"), ensure_ascii=False, indent=2)
print(f"wk: {action} {SLUG} -> resources={len(res)}")

# openapi.json
oa_path = f"{H}/public/openapi.json"
try:
    oa = json.load(open(oa_path))
    key = f"/api/x402/{SLUG}"
    if "paths" in oa and key not in oa["paths"]:
        qdesc = meta["exampleQuery"]["description"]
        from urllib.parse import quote
        oa["paths"][key] = {
            "get": {
                "summary": NAME,
                "description": desc,
                "parameters": [
                    {"name": "description", "in": "query", "required": True,
                     "schema": {"type": "string"},
                     "description": "your listing description text, URL-encoded",
                     "example": quote(qdesc)},
                ],
                "responses": {"200": {"description": "paid result"},
                              "402": {"description": "x402 v2 payment challenge"}},
            }
        }
        json.dump(oa, open(oa_path, "w"), ensure_ascii=False, indent=2)
        print(f"openapi: added {key} (paths={len(oa['paths'])})")
    else:
        print("openapi: already present")
except FileNotFoundError:
    print("openapi.json not found, skipped")

# llms.txt both copies
for txt in [f"{H}/public/llms.txt", f"{H}/llms.txt"]:
    p = Path(txt)
    if not p.exists():
        print(f"llms.txt missing: {txt}")
        continue
    content = p.read_text()
    if SLUG in content:
        print(f"llms.txt already has {SLUG}: {txt}")
        continue
    short = desc.split(". ")[0] + "."
    line = f"- [{NAME}](https://sipiteno.com/api/x402/{SLUG}): {short} $0.002/call."
    p.write_text(content.rstrip() + "\n" + line + "\n")
    print(f"llms.txt: appended -> {txt}")

print("DONE 268")
