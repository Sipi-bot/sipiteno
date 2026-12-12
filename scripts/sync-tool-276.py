#!/usr/bin/env python3
"""Sync tool #276 x402-mpp-fit into wk registry, openapi.json, llms.txt (root+public)."""
import json, subprocess, sys
from pathlib import Path

H = Path.home() / "sipiteno"
SLUG = "x402-mpp-fit"
NAME = "x402-mpp-fit"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and "resources" in wk else wk

node_script = f"""
import {{ mppFitTool }} from '{H}/api/_lib/x402tools/x402-mpp-fit.mjs';
const t = mppFitTool;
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

oa_path = f"{H}/public/openapi.json"
oa = json.load(open(oa_path))
key = f"/api/x402/{SLUG}"
if key not in oa["paths"]:
    from urllib.parse import quote
    oa["paths"][key] = {
        "get": {
            "summary": NAME,
            "description": desc,
            "parameters": [
                {"name": "price_amount_usd", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "your per-call price in USD, e.g. 0.004",
                 "example": quote("0.004")},
                {"name": "rail", "in": "query", "required": True,
                 "schema": {"type": "string", "enum": ["x402", "mpp-tempo", "both"]},
                 "description": "settlement rail",
                 "example": quote("x402")},
                {"name": "offers_shape", "in": "query", "required": True,
                 "schema": {"type": "string", "enum": ["yes", "no"]},
                 "description": "yes if openapi x-payment-info carries the offers[] canonical shape",
                 "example": quote("yes")},
                {"name": "www_auth", "in": "query", "required": False,
                 "schema": {"type": "string", "enum": ["yes", "no"]},
                 "description": "yes if the 402 carries WWW-Authenticate, default no",
                 "example": quote("yes")},
                {"name": "free_preview", "in": "query", "required": False,
                 "schema": {"type": "string", "enum": ["yes", "no"]},
                 "description": "yes if a free preview route exists, default no",
                 "example": quote("yes")},
            ],
            "responses": {"200": {"description": "paid result"},
                          "402": {"description": "x402 v2 payment challenge"}},
        }
    }
    json.dump(oa, open(oa_path, "w"), ensure_ascii=False, indent=2)
    print(f"openapi: added {key} (paths={len(oa['paths'])})")
else:
    print("openapi: already present")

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

# registry count gate: TOOLS registry length vs wk entries
gate = subprocess.run(["node", "--input-type=module", "-e",
    "import h from '../api/x402/[tool].mjs'; import { readFile } from 'node:fs/promises';"
    f"const wk = JSON.parse(await readFile('{wk_path}','utf8'));"
    "const res = wk.resources || wk;"
    f"const n = (await readFile('{H}/api/x402/[tool].mjs','utf8')).match(/\"x402-[a-z0-9-]+\": \\w+Tool,/g)?.length || 0;"
    "console.log('registry entries:', n, 'wk entries:', res.length, n === res.length ? 'GATE OK' : 'GATE MISMATCH');"],
    capture_output=True, text=True, cwd=str(H / "api" / "x402"))
print(gate.stdout.strip() or gate.stderr[:300])

print("DONE 276")
