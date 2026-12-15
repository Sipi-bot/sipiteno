#!/usr/bin/env python3
"""One-shot (15 Dec 2026): backfill x-payment-info (canonical offers+price+protocols
shape matching the live 317 paid ops) onto every /api/x402 op that runs 402 but
lacks payment metadata in public/openapi.json; drop stale paths that 404 live.
Idempotent - safe to rerun."""
import json, re, urllib.request, urllib.error

P = "public/openapi.json"
d = json.load(open(P))

CANON = {
    "x402": {"x402": {}},
    "mpp": {"mpp": {"method": "x402", "intent": "charge", "currency": "USDC"}},
}

added, got402, dropped = 0, 0, []
for k in list(d["paths"].keys()):
    if not k.startswith("/api/x402/"):
        continue
    # stale route check: probe live once per path (GET)
    op_any = next((o for o in d["paths"][k].values() if isinstance(o, dict)), None)
    if op_any is None:
        continue
    has_pay = any(
        isinstance(o, dict) and "x-payment-info" in o for o in d["paths"][k].values()
    )
    if not has_pay:
        try:
            r = urllib.request.urlopen("https://sipiteno.com" + k, timeout=20)
            code = r.status
        except urllib.error.HTTPError as e:
            code = e.code
        except Exception:
            code = None
        if code == 404:
            dropped.append(k)
            continue
    for method, op in d["paths"][k].items():
        if method not in ("get", "post") or not isinstance(op, dict):
            continue
        if "x-payment-info" in op:
            continue
        desc = op.get("description", "") or ""
        m = re.search(r"\$([0-9]+(?:\.[0-9]+)?)\s*USDC", desc)
        usd = float(m.group(1)) if m else 0.002
        amount = str(int(round(usd * 1_000_000)))
        short = (op.get("summary", "") or "")[:120]
        op["x-payment-info"] = {
            "offers": [{
                "intent": "charge",
                "method": "x402",
                "amount": amount,
                "currency": "usdc",
                "description": short,
            }],
            "price": {"mode": "fixed", "currency": "USD", "amount": f"{usd:g}"},
            "protocols": [CANON["x402"], CANON["mpp"]],
        }
        resp = op.setdefault("responses", {})
        if "402" not in resp:
            resp["402"] = {"description": "Payment Required"}
            got402 += 1
        added += 1

for k in dropped:
    d["paths"].pop(k, None)

with open(P, "w") as f:
    json.dump(d, f, indent=1)
    f.write("\n")
print(f"payment-info added: {added}, 402-responses added: {got402}, stale paths dropped: {dropped}")
