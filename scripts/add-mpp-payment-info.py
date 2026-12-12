#!/usr/bin/env python3
"""One-shot: add MPP discovery x-payment-info to every /api/x402 path in
public/openapi.json that lacks it. Price parsed from description ($X USDC),
default 0.002000. Idempotent - safe to rerun."""
import json, re

P = "public/openapi.json"
d = json.load(open(P))
paths = d["paths"]
added = 0
for k, v in paths.items():
    if not k.startswith("/api/x402/"):
        continue
    for method, op in v.items():
        if method not in ("get", "post") or not isinstance(op, dict):
            continue
        if "x-payment-info" in op:
            continue
        desc = op.get("description", "") or ""
        m = re.search(r"\$([0-9]+(?:\.[0-9]+)?)\s*USDC", desc)
        price = f"{float(m.group(1)):.6f}" if m else "0.002000"
        op["x-payment-info"] = {
            "price": {"mode": "fixed", "currency": "USD", "amount": price},
            "protocols": [{"x402": {}}],
        }
        added += 1

with open(P, "w") as f:
    json.dump(d, f, indent=1)
    f.write("\n")

with_pay = sum(1 for k, v in paths.items() if "x-payment-info" in json.dumps(v))
print(f"added: {added} | paths now with x-payment-info: {with_pay}/{len(paths)}")
