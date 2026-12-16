#!/usr/bin/env python3.11
"""Sync x402-startup-signal-lookup into wk registry, openapi.json, llms.txt (root+public)."""
import json, re

H = "/Users/sipi/sipiteno"
slug = "x402-startup-signal-lookup"
url = f"https://sipiteno.com/api/x402/{slug}"

mod = open(f"{H}/api/_lib/x402tools/{slug}.mjs").read()
desc = re.search(r"description:\s*\n\s*\"(.*?)\",", mod, re.S).group(1)
assert len(desc) <= 500, f"description too long: {len(desc)}"
req = ["org", "sector"]
params_desc = dict(re.findall(r"(\w+): \{ description: \"(.*?)\" \}", mod))
assert "org" in params_desc and "sector" in params_desc
example_query = {"org": "langchain-ai"}

# --- wk registry: keep alphabetical order by url ---
wk_path = f"{H}/public/.well-known/x402"
wk = json.load(open(wk_path))
if not any(r["url"] == url for r in wk["resources"]):
    entry = {
        "url": url,
        "description": desc + " Free preview at " + url + "-preview.",
        "methods": ["GET"],
        "category": "Data",
        "metadata": {
            "exampleQuery": example_query,
            "inputSchema": {"type": "object",
                "properties": {"org": {"type": "string"}, "sector": {"type": "string"}},
                "required": ["org"]},
            "outputSchema": {"type": "object", "properties": {
                "org": {"type": "string"}, "sector": {"type": "string"},
                "commit_velocity_14d": {"type": "number"}, "last_seen": {"type": "string"}}},
            "exampleOutput": {"org": "langchain-ai", "sector": "enterprise-saas",
                "commit_velocity_14d": 226, "last_seen": "2026-11-23"},
        },
    }
    idx = next((i for i, r in enumerate(wk["resources"]) if r["url"] > url), len(wk["resources"]))
    wk["resources"].insert(idx, entry)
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
        "summary": "Sipiteno Startup Signal Lookup",
        "description": desc,
        "parameters": [
            {"name": k, "in": "query", "required": k == "org", "schema": {"type": "string"}, "description": params_desc[k]}
            for k in ["org", "sector"]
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
    "Params: " + "; ".join(f"{k} ({params_desc[k]})" for k in ["org", "sector"]) + "\n"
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
