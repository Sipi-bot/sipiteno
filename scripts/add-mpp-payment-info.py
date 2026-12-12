#!/usr/bin/env python3
"""One-shot: rewrite every /api/x402 x-payment-info in public/openapi.json to
the canonical payment-discovery draft shape (offers[] with base-unit integer
amounts), add x-service-info root metadata, and ensure a 402 response on
every paid operation. Idempotent - safe to rerun."""
import json, re

P = "public/openapi.json"
d = json.load(open(P))

d.setdefault("x-service-info", {
    "categories": ["ai", "payments", "agent-infrastructure"],
    "docs": {
        "homepage": "https://sipiteno.com",
        "apiReference": "https://sipiteno.com/x402-catalog.html",
        "llms": "https://sipiteno.com/llms.txt",
    },
})

added, fixed, got402 = 0, 0, 0
for k, v in d["paths"].items():
    if not k.startswith("/api/x402/"):
        continue
    for method, op in v.items():
        if method not in ("get", "post") or not isinstance(op, dict):
            continue
        desc = (op.get("description", "") or "")
        if "x-payment-info" not in op:
            # paid tool: price from description, default $0.002 = 2000 base units (USDC 6 dec)
            m = re.search(r"\$([0-9]+(?:\.[0-9]+)?)\s*USDC", desc)
            usd = float(m.group(1)) if m else 0.002
            base = str(int(round(usd * 1_000_000)))
            short = (op.get("summary", "") or "")[:120]
            op["x-payment-info"] = {
                "offers": [{
                    "intent": "charge",
                    "method": "x402",
                    "amount": base,
                    "currency": "usdc",
                    "description": short,
                }]
            }
            added += 1
        else:
            # migrate legacy shape {price:{amount USD}, protocols:[...]} -> offers[]
            cur = op["x-payment-info"]
            if "offers" not in cur:
                usd = float(cur.get("price", {}).get("amount", "0.002"))
                base = str(int(round(usd * 1_000_000)))
                short = (op.get("summary", "") or "")[:120]
                op["x-payment-info"] = {
                    "offers": [{
                        "intent": "charge",
                        "method": "x402",
                        "amount": base,
                        "currency": "usdc",
                        "description": short,
                    }]
                }
                fixed += 1
        # validation: paid ops must include a 402 response
        resp = op.setdefault("responses", {})
        if "402" not in resp:
            resp["402"] = {"description": "Payment Required"}
            got402 += 1

with open(P, "w") as f:
    json.dump(d, f, indent=1)
    f.write("\n")
print(f"added: {added}, migrated: {fixed}, 402-responses added: {got402}")
