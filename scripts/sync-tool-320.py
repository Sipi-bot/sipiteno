#!/usr/bin/env python3
"""Sync tool #320 x402-position-sizing into wk registry, openapi.json, llms.txt (root+public)."""
import json, subprocess, sys
from pathlib import Path
from urllib.parse import quote

H = Path.home() / "sipiteno"
SLUG = "x402-position-sizing"
NAME = "x402-position-sizing"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and "resources" in wk else wk

node_script = f"""
import {{ positionSizingTool }} from '{H}/api/_lib/x402tools/x402-position-sizing.mjs';
const t = positionSizingTool;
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
entry = {"url": url, "description": desc, "methods": ["GET"], "category": "trading"}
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
                {"name": "mode", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "kelly (default), fixed_fraction or vol_target",
                 "example": quote("kelly")},
                {"name": "equity", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "account equity in USD",
                 "example": quote("10000")},
                {"name": "stopPct", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "entry-to-stop distance in % of entry price",
                 "example": quote("2")},
                {"name": "winRate", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "mode=kelly: win rate as 0-1 or 0-100",
                 "example": quote("55")},
                {"name": "payoffRatio", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "mode=kelly: average win / average loss, > 0",
                 "example": quote("1.8")},
                {"name": "riskPct", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "mode=fixed_fraction: % of equity to risk per trade",
                 "example": quote("2")},
                {"name": "targetVol", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "mode=vol_target: target annualized vol in %",
                 "example": quote("20")},
                {"name": "realizedVol", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "mode=vol_target: realized annualized vol in %",
                 "example": quote("40")},
                {"name": "fundingApr", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "annualized funding cost on notional in % (0 = ignore)",
                 "example": quote("12")},
                {"name": "fundingBudgetApr", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "max funding cost as % of equity per year (default 5)",
                 "example": quote("15")},
                {"name": "maxLeverage", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "leverage ceiling, 1-100 (default 10)",
                 "example": quote("5")},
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

print("DONE 320")
