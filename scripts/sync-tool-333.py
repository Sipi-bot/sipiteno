#!/usr/bin/env python3
"""Sync tool #333 x402-crm-followup-roi into wk registry, openapi.json, llms.txt (root+public)."""
import json, subprocess, sys
from pathlib import Path
from urllib.parse import quote

H = Path.home() / "sipiteno"
SLUG = "x402-crm-followup-roi"
NAME = "x402-crm-followup-roi"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and "resources" in wk else wk

node_script = f"""
import {{ crmFollowupRoiTool }} from '{H}/api/_lib/x402tools/x402-crm-followup-roi.mjs';
const t = crmFollowupRoiTool;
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
entry = {"url": url, "description": desc, "methods": ["GET"], "category": "saas-ops"}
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
    oa["paths"][key] = {
        "get": {
            "summary": NAME,
            "description": desc,
            "parameters": [
                {"name": "deal_value_usd", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "deal value USD",
                 "example": quote("12000")},
                {"name": "touches_done", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "follow-up touches already done",
                 "example": quote("1")},
                {"name": "uplift_pct_per_touch", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "close-rate uplift percent per touch",
                 "example": quote("0.8")},
                {"name": "touch_cost_usd", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "cost of one touch",
                 "example": quote("4")},
                {"name": "touches_max", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "maximum sensible touches",
                 "example": quote("8")},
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

print("DONE 333")
