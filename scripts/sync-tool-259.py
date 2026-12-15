#!/usr/bin/env python3.11
"""Sync tool #259 x402-agent-accountant-loop into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-agent-accountant-loop"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\s*\n\s*"(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"
req = re.search(r'required: \[(.*?)\]', mod, re.S).group(1)
required = [p.strip().strip('"') for p in req.split(",")]

# --- wk registry ---
wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-agent-market-share" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": {"agent_id": "19353", "chain": "base", "budget_usdc": "5", "planned_calls": "10", "planned_price_usd": "0.002"},
            "inputSchema": {"type": "object",
                "properties": {
                    "agent_id": {"type": "string"},
                    "chain": {"type": "string"},
                    "budget_usdc": {"type": "string"},
                    "planned_calls": {"type": "number"},
                    "planned_price_usd": {"type": "string"},
                },
                "required": required},
            "outputSchema": {"type": "object", "properties": {"decision": {"type": "string"}, "receipt_note": {"type": "string"}}, "required": ["decision", "receipt_note"]},
            "exampleOutput": {"decision": "buy", "counterparty": {"agent_id": "19353", "chain": "base", "ladder_verdict": "monetized"}, "budget": {"starting": 5, "spent_so_far": 0.002, "remaining": 4.998}},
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
        "summary": "Sipiteno Accountant Loop",
        "description": desc,
        "parameters": [
            {"name": k, "in": "query", "schema": {"type": "string"}, "required": k in required, "description": v.get("description", "")}
            for k, v in {"agent_id": {"description": "ERC-8004 agent id"}, "chain": {"description": "chain, default base"},
                         "budget_usdc": {"description": "session budget USDC"}, "planned_calls": {"description": "planned calls"},
                         "planned_price_usd": {"description": "price per call USD"}}.items()
        ],
        "responses": {"200": {"description": "result"}, "402": {"description": "payment required"}},
    }
})
raw_oa = open(oa_path).read()
indent_oa = 2 if re.match(r'^\{\n  "', raw_oa) else 4
with open(oa_path, "w") as f:
    json.dump(oa, f, indent=indent_oa)
    f.write("\n")

# --- llms.txt ---
block = (
    f"### {slug}\nGET {url}\n{desc}\n"
    "Params: agent_id (required); chain, budget_usdc, planned_calls, planned_price_usd optional\n"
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
