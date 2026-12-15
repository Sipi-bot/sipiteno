#!/usr/bin/env python3.11
"""Sync tool #260 x402-agent-age-check into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-agent-age-check"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\n    "(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"
params_order = re.search(r'required: \[(.*?)\]', mod, re.S).group(1)
req = [p.strip().strip('"') for p in params_order.split(",")]

# --- wk registry ---
wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-agent-accountant-loop" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": {"agent_id": "1235480", "chain": "base"},
            "inputSchema": {"type": "object",
                "properties": {
                    "agent_id": {"type": "string", "description": "ERC-8004 agent id (uint256), e.g. 1235480"},
                    "chain": {"type": "string", "enum": ["base", "ethereum"], "description": "default base"},
                },
                "required": ["agent_id"]},
            "outputSchema": {"type": "object", "properties": {"verdict": {"type": "string"}, "age_days": {"type": "number"}}, "required": ["verdict", "age_days"]},
            "exampleOutput": {"verdict": "established_agent", "age_days": 214, "first_mint_block": 29834112, "registered_at": "2026-05-11T00:00:00.000Z", "chain": "base"},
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
        "summary": "Sipiteno Agent Age Check",
        "description": desc,
        "parameters": [],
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
    "Params: agent_id (required), chain\n"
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
