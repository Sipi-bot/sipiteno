#!/usr/bin/env python3.11
"""Sync tool #262 x402-delivery-proof into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-delivery-proof"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\n    "(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"

# --- wk registry ---
wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-registry-noise-index" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": {
                "payment_tx": "0x543e5356f1c388975edc81e045cffdcf656461593feab",
                "response_sha256": "a" * 64,
                "endpoint": "https://example.com/api/data",
                "endpoint_version": "v2.1",
                "ttl_hours": "720",
            },
            "inputSchema": {"type": "object", "properties": {"payment_tx": {"type": "string"}, "response_sha256": {"type": "string"}, "endpoint": {"type": "string"}, "endpoint_version": {"type": "string"}, "ttl_hours": {"type": "number"}}, "required": ["payment_tx"]},
            "outputSchema": {"type": "object", "properties": {"verdict": {"type": "string"}, "evidence_score": {"type": "number"}, "missing_gaps": {"type": "array"}}, "required": ["verdict"]},
            "exampleOutput": {"verdict": "full_evidence", "evidence_score": 100, "missing_gaps": [], "receipt": {"payment_ref": "0x543e...", "response_sha256": "aaaa...", "expires_at": "2027-01-11T00:00:00.000Z"}},
        },
    })
raw = open(wk_path).read()
indent = 2 if re.match(r'^\{\n  "', raw) else 4
with open(wk_path, "w") as f:
    json.dump(wk, f, indent=indent)
    f.write("\n")

# --- openapi.json ---
oa_path = f"{H}/public/openapi.json"
oa = json.load(open(oa_path))
oa["paths"].setdefault(f"/api/x402/{slug}", {
    "get": {
        "summary": "Sipiteno Delivery Proof",
        "description": desc,
        "parameters": [
            {"name": "payment_tx", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "response_sha256", "in": "query", "required": False, "schema": {"type": "string"}},
            {"name": "endpoint", "in": "query", "required": False, "schema": {"type": "string"}},
            {"name": "endpoint_version", "in": "query", "required": False, "schema": {"type": "string"}},
            {"name": "ttl_hours", "in": "query", "required": False, "schema": {"type": "number"}},
        ],
        "responses": {"200": {"description": "result"}, "402": {"description": "payment required"}},
    }
})
raw_oa = open(oa_path).read()
indent_oa = 2 if re.match(r'^\{\n  "', raw_oa) else 4
with open(oa_path, "w") as f:
    json.dump(oa, f, indent=indent_oa)
    f.write("\n")

# --- llms.txt (append same block to public + root) ---
block = (
    f"### {slug}\nGET {url}\n{desc}\n"
    "Params: payment_tx= (required), response_sha256=, endpoint=, endpoint_version=, ttl_hours=\n"
    f"Free preview: {url}-preview\n"
)
for llms in (f"{H}/public/llms.txt", f"{H}/llms.txt"):
    txt = open(llms).read()
    if slug not in txt:
        if not txt.endswith("\n"):
            txt += "\n"
        txt += block + "\n"
        open(llms, "w").write(txt)

print("synced: wk", len(wk["resources"]), "resources; desc", len(desc), "chars")
