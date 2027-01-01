#!/usr/bin/env python3.11
"""Sync tools #344 eudr-deadline + #345 gdpr-dsr-clock into wk registry, openapi.json, llms.txt (root+public)."""
import json, re, subprocess, sys
from pathlib import Path
from urllib.parse import quote

H = Path("/tmp/compliance-build")
TOOLS = [
    ("eudr-deadline", "eudrDeadlineTool", "compliance"),
    ("gdpr-dsr-clock", "gdprDsrClockTool", "compliance"),
]

def tool_meta(slug, export):
    node_script = f"""
import {{ {export} as t }} from '{H}/api/_lib/x402tools/{slug}.mjs';
console.log(JSON.stringify({{ slug: t.slug, description: t.description, exampleQuery: t.exampleQuery, priceAtomic: t.priceAtomic }}));
"""
    out = subprocess.run(["node", "--input-type=module", "-e", node_script], capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit(f"node import failed for {slug}: {out.stderr[:400]}")
    return json.loads(out.stdout)

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and "resources" in wk else wk
before = len(res)

for slug, export, category in TOOLS:
    meta = tool_meta(slug, export)
    desc = meta["description"]
    assert len(desc) <= 500, f"{slug}: description too long for wk: {len(desc)}"
    assert slug in desc, f"{slug}: slug missing from description"
    assert meta["priceAtomic"] == 50000, f"{slug}: priceAtomic must be 50000 ($0.05)"

    url = f"https://sipiteno.com/api/x402/{slug}"
    entry = {"url": url, "description": desc, "methods": ["GET"], "category": category}
    existing = [r for r in res if r.get("url") == url]
    if existing:
        existing[0].update(entry)
        action = "updated"
    else:
        res.append(entry)
        action = "added"
    print(f"wk: {action} {slug} -> resources={len(res)}")

json.dump(wk, open(wk_path, "w"), ensure_ascii=False, indent=2)

oa_path = f"{H}/public/openapi.json"
oa = json.load(open(oa_path))

for slug, export, _category in TOOLS:
    meta = tool_meta(slug, export)
    desc = meta["description"]
    key = f"/api/x402/{slug}"
    if key in oa["paths"]:
        print(f"openapi: already present {key}")
        continue
    params = []
    for pname, pdef in meta["exampleQuery"].items():
        params.append({
            "name": pname, "in": "query", "required": slug in ("eudr-deadline", "gdpr-dsr-clock") and pname in (("commodity", "role", "placement_date") if slug == "eudr-deadline" else ("dsr_type", "received_date")),
            "schema": {"type": "string"},
            "description": pdef,
            "example": quote(str(pdef)),
        })
    # description strings double as param descriptions via module meta; re-fetch from module params
    oa["paths"][key] = {
        "get": {
            "summary": slug,
            "description": desc,
            "parameters": params,
            "responses": {"200": {"description": "paid result"},
                          "402": {"description": "x402 v2 payment challenge"}},
        }
    }
    print(f"openapi: added {key} (paths={len(oa['paths'])})")

json.dump(oa, open(oa_path, "w"), ensure_ascii=False, indent=2)

for txt in [f"{H}/public/llms.txt", f"{H}/llms.txt"]:
    p = Path(txt)
    if not p.exists():
        print(f"llms.txt missing: {txt}")
        continue
    content = p.read_text()
    added = 0
    for slug, _export, _category in TOOLS:
        if f"/api/x402/{slug}" in content:
            print(f"llms.txt already has {slug}: {txt}")
            continue
        meta = tool_meta(slug, _export)
        short = meta["description"].split(". ")[0] + "."
        line = f"- [{slug}](https://sipiteno.com/api/x402/{slug}): {short} $0.05/call."
        p.write_text(content.rstrip() + "\n" + line + "\n")
        content = p.read_text()
        added += 1
    if added:
        print(f"llms.txt: appended {added} line(s) -> {txt}")

print("DONE 344/345")
