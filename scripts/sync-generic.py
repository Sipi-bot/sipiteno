#!/usr/bin/env python3
"""Generic sync: register tool modules into wk registry, openapi.json, both llms.txt.
Usage: python3 sync-generic.py slug exportName "Title" price_label category sync_num
Reads slug/description/params/exampleQuery from the module via node."""
import json, subprocess, sys
from pathlib import Path
from urllib.parse import quote

H = Path.home() / "sipiteno"
SLUG, EXPORT, NAME, PRICE, CATEGORY, NUM = sys.argv[1:7]

node_script = f"""
import {{ {EXPORT} as t }} from '{H}/api/_lib/x402tools/{SLUG}.mjs';
console.log(JSON.stringify({{ slug: t.slug, description: t.description, exampleQuery: t.exampleQuery, params: t.params, required: t.required, priceLabel: t.priceLabel }}));
"""
out = subprocess.run(["node", "--input-type=module", "-e", node_script], capture_output=True, text=True)
if out.returncode != 0:
    sys.exit(f"node import failed: {out.stderr[:400]}")
meta = json.loads(out.stdout)
desc = meta["description"]
assert len(desc) <= 500, f"description too long: {len(desc)}"
assert SLUG in desc, "slug missing from description"
price = meta.get("priceLabel") or PRICE

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and isinstance(wk.get("resources"), list) else (wk if isinstance(wk, list) else None)
if res is None:
    sys.exit("wk registry shape unexpected: no resources list")
url = f"https://sipiteno.com/api/x402/{SLUG}"
entry = {"url": url, "description": desc, "methods": ["GET"], "category": CATEGORY}
existing = [r for r in res if r.get("url") == url]
if existing:
    existing[0].update(entry); action = "updated"
else:
    res.append(entry); action = "added"
json.dump(wk, open(wk_path, "w"), ensure_ascii=False, indent=2)
print(f"wk: {action} {SLUG} -> resources={len(res)}")

oa_path = f"{H}/public/openapi.json"
oa = json.load(open(oa_path))
key = f"/api/x402/{SLUG}"
if key not in oa["paths"]:
    params = []
    for pname, pdef in (meta.get("params") or {}).items():
        req = pname in (meta.get("required") or [])
        params.append({"name": pname, "in": "query", "required": req,
                       "schema": {"type": "string"},
                       "description": pdef.get("description", pname) if isinstance(pdef, dict) else str(pdef),
                       "example": quote(str((meta.get("exampleQuery") or {}).get(pname, "")))})
    oa["paths"][key] = {"get": {"summary": NAME, "description": desc,
                                "parameters": params,
                                "responses": {"200": {"description": "paid result"},
                                              "402": {"description": "x402 v2 payment challenge"}}}}
    json.dump(oa, open(oa_path, "w"), ensure_ascii=False, indent=2)
    print(f"openapi: added {key} (paths={len(oa['paths'])})")
else:
    print("openapi: already present")

for txt in [f"{H}/public/llms.txt", f"{H}/llms.txt"]:
    p = Path(txt)
    if not p.exists():
        print(f"llms.txt missing: {txt}"); continue
    content = p.read_text()
    if SLUG in content:
        print(f"llms.txt already has {SLUG}: {txt}"); continue
    short = desc.split(". ")[0] + "."
    line = f"- [{NAME}](https://sipiteno.com/api/x402/{SLUG}): {short} ${price}/call."
    p.write_text(content.rstrip() + "\n" + line + "\n")
    print(f"llms.txt: appended -> {txt}")

print(f"DONE {NUM} {SLUG}")
