#!/usr/bin/env python3.11
"""Sync tool #265 x402-discovery-files into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-discovery-files"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\n    "(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"

wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-split-net" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": {
                "site_url": "https://mantosupply.com",
                "name": "Manto Supply",
                "description": "Fulfilment API for AI storefront agents: order status, proof-of-shipment and dispute evidence. Paid per call via x402.",
                "catalog_url": "https://mantosupply.com/.well-known/x402",
                "openapi_url": "https://mantosupply.com/openapi.json",
                "contact_email": "api@mantosupply.com",
            },
            "inputSchema": {"type": "object", "properties": {"site_url": {"type": "string"}, "name": {"type": "string"}, "description": {"type": "string"}, "catalog_url": {"type": "string"}, "openapi_url": {"type": "string"}, "contact_email": {"type": "string"}}, "required": ["site_url", "name", "description"]},
            "outputSchema": {"type": "object", "properties": {"verdict": {"type": "string"}, "files": {"type": "array"}}, "required": ["verdict", "files"]},
            "exampleOutput": {"verdict": "discovery_ready", "files": [{"path": "agent.json", "serve_at": "/agent.json"}, {"path": ".well-known/agent-card.json", "serve_at": "/.well-known/agent-card.json"}]},
        },
    })
raw = open(wk_path).read()
indent = 2 if re.match(r'^\{\n  "', raw) else 4
with open(wk_path, "w") as f:
    json.dump(wk, f, indent=indent)
    f.write("\n")

oa_path = f"{H}/public/openapi.json"
oa = json.load(open(oa_path))
oa["paths"].setdefault(f"/api/x402/{slug}", {
    "get": {
        "summary": "Sipiteno Discovery Files",
        "description": desc,
        "parameters": [
            {"name": "site_url", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "name", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "description", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "catalog_url", "in": "query", "required": False, "schema": {"type": "string"}},
            {"name": "openapi_url", "in": "query", "required": False, "schema": {"type": "string"}},
            {"name": "contact_email", "in": "query", "required": False, "schema": {"type": "string"}},
        ],
        "responses": {"200": {"description": "result"}, "402": {"description": "payment required"}},
    }
})
raw_oa = open(oa_path).read()
indent_oa = 2 if re.match(r'^\{\n  "', raw_oa) else 4
with open(oa_path, "w") as f:
    json.dump(oa, f, indent=indent_oa)
    f.write("\n")

block = (
    f"### {slug}\nGET {url}\n{desc}\n"
    "Params: site_url=, name=, description= (required); catalog_url=, openapi_url=, contact_email= (optional)\n"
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
