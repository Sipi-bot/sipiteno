#!/usr/bin/env python3
"""Sync tool #321 x402-invoice-dispute into wk registry, openapi.json, llms.txt (root+public)."""
import json, subprocess, sys
from pathlib import Path
from urllib.parse import quote

H = Path.home() / "sipiteno"
SLUG = "x402-invoice-dispute"
NAME = "x402-invoice-dispute"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and "resources" in wk else wk

node_script = f"""
import {{ invoiceDisputeTool }} from '{H}/api/_lib/x402tools/x402-invoice-dispute.mjs';
const t = invoiceDisputeTool;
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
entry = {"url": url, "description": desc, "methods": ["GET"], "category": "trust"}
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
                {"name": "invoice_id", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "your invoice reference",
                 "example": quote("INV-2041-88")},
                {"name": "invoice_total", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "invoice total in USDC",
                 "example": quote("25.00")},
                {"name": "amount_paid", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "amount the buyer actually paid in USDC",
                 "example": quote("25.00")},
                {"name": "delivered_calls", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "delivered calls in your usage logs for this invoice",
                 "example": quote("118")},
                {"name": "disputed_reason", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "services_not_received | amount_mismatch | duplicate_charge | unauthorized",
                 "example": quote("services_not_received")},
                {"name": "evidence_tx", "in": "query", "required": False,
                 "schema": {"type": "string"},
                 "description": "on-chain settlement reference (tx hash)",
                 "example": quote("0x9c2f4b7a1e8d6c3b5a09f7e2d4c6b8a0f3e5d7c9b1a3f5e7d9c2b4a6f8e0d3c5b")},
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
    line = f"- [{NAME}](https://sipiteno.com/api/x402/{SLUG}): {short} $0.005/call."
    p.write_text(content.rstrip() + "\n" + line + "\n")
    print(f"llms.txt: appended -> {txt}")

print("DONE 321")
