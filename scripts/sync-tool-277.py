#!/usr/bin/env python3.11
"""Sync tool #277 x402-agent-fleet-budget into wk registry, openapi.json, llms.txt (root+public)."""
import json, re, sys

H = "/Users/sipi/sipiteno"
slug = "x402-agent-fleet-budget"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r'description:\s*\n\s*"(.*?)",', mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"
params_order = re.search(r'required: \[(.*?)\]', mod, re.S).group(1)
req = [p.strip().strip('"') for p in params_order.split(",")]
params_desc = dict(re.findall(r'(\w+): \{ description: "(.*?)" \}', mod))
assert set(req) == set(params_desc), (set(req) ^ set(params_desc))

example_query = {
    "fleet_budget_usd": "300", "days": "30", "price_usd": "0.002",
    "call_counts": "500,400,300,200,100", "reserve_pct": "10",
}

# --- wk registry ---
wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    idx = max(i for i, r in enumerate(wk["resources"]) if "/api/x402/x402-agent-budget-pacing" in r["url"]) + 1
    wk["resources"].insert(idx, {
        "url": url,
        "description": desc,
        "methods": ["GET"],
        "category": "Apis",
        "metadata": {
            "exampleQuery": example_query,
            "inputSchema": {"type": "object",
                "properties": {k: {"type": "string"} for k in req},
                "required": req},
            "outputSchema": {"type": "object", "properties": {"verdict": {"type": "string"}}},
            "exampleOutput": {"verdict": "fleet_healthy"},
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
        "summary": "Sipiteno Agent Fleet Budget",
        "description": desc,
        "parameters": [
            {"name": k, "in": "query", "required": True, "schema": {"type": "string"}, "description": params_desc[k]}
            for k in req
        ],
        "responses": {"200": {"description": "result"}, "402": {"description": "payment required"}},
    }
})
raw_oa = open(oa_path).read()
indent_oa = 2 if re.match(r'^\{\n  "', raw_oa) else 4
with open(oa_path, "w") as f:
    json.dump(oa, f, indent=indent_oa)
    f.write("\n")

# --- llms.txt (append same 6-line block to public + root) ---
block = (
    f"### {slug}\nGET {url}\n{desc}\n"
    "Params: " + "; ".join(f"{k} ({params_desc[k]})" for k in req) + "\n"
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
