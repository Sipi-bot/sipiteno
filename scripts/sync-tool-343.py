#!/usr/bin/env python3.11
"""Sync tool #343 x402-rerank-cost into wk registry, openapi.json, llms.txt (root+public)."""
import json, re, subprocess, sys
from pathlib import Path
from urllib.parse import quote

H = Path("/tmp/x402-rerank-deploy")
SLUG = "x402-rerank-cost"
NAME = "x402-rerank-cost"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
res = wk["resources"] if isinstance(wk, dict) and "resources" in wk else wk

node_script = f"""
import {{ rerankCostTool as rerankCostTool }} from '{H}/api/_lib/x402tools/x402-rerank-cost.mjs';
const t = rerankCostTool;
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
entry = {"url": url, "description": desc, "methods": ["GET"], "category": "ai-agents"}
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
                {"name": "queries_per_day", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "RAG queries per day, whole number",
                 "example": quote("2000")},
                {"name": "candidates_per_query", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "candidate chunks the reranker reads per query",
                 "example": quote("20")},
                {"name": "avg_doc_tokens", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "average tokens per candidate chunk",
                 "example": quote("400")},
                {"name": "avg_query_tokens", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "average tokens per query",
                 "example": quote("50")},
                {"name": "rerank_usd_per_mtok", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "reranker price per 1M tokens, USD",
                 "example": quote("1")},
                {"name": "llm_in_usd_per_mtok", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "LLM context-input price per 1M tokens, USD",
                 "example": quote("2.5")},
                {"name": "top_n", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "chunks fed to the LLM after reranking, whole number",
                 "example": quote("5")},
                {"name": "days_per_month", "in": "query", "required": True,
                 "schema": {"type": "string"},
                 "description": "querying days per month, whole number",
                 "example": quote("30")},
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

print("DONE 343")
