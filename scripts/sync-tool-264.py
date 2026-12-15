#!/usr/bin/env python3.11
"""Sync tool #264 x402-split-net into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-split-net"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\n    "(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"

# --- wk registry ---
wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-dispute-pack" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": {
                "price_usdc": "1.00",
                "payees": "fee:10,alice:35,bob:20,carol:35",
                "protocol_fee_bps": "250",
                "gas_fee_usdc": "0.004",
            },
            "inputSchema": {"type": "object", "properties": {"price_usdc": {"type": "number"}, "payees": {"type": "string"}, "protocol_fee_bps": {"type": "number"}, "gas_fee_usdc": {"type": "number"}}, "required": ["price_usdc", "payees"]},
            "outputSchema": {"type": "object", "properties": {"verdict": {"type": "string"}, "distributable_usdc": {"type": "number"}, "payee_lines": {"type": "array"}}, "required": ["verdict", "payee_lines"]},
            "exampleOutput": {"verdict": "split_ok", "distributable_usdc": 0.971, "payee_lines": [{"name": "alice", "share_pct": 35, "net_usdc": 0.33985}]},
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
        "summary": "Sipiteno Split Net",
        "description": desc,
        "parameters": [
            {"name": "price_usdc", "in": "query", "required": True, "schema": {"type": "number"}},
            {"name": "payees", "in": "query", "required": True, "schema": {"type": "string"}},
            {"name": "protocol_fee_bps", "in": "query", "required": False, "schema": {"type": "number"}},
            {"name": "gas_fee_usdc", "in": "query", "required": False, "schema": {"type": "number"}},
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
    "Params: price_usdc= (required), payees= (required, e.g. fee:10,alice:35), protocol_fee_bps=, gas_fee_usdc=\n"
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
