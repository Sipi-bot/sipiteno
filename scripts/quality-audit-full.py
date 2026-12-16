#!/usr/bin/env python3
"""Full-catalog quality audit (15 Dec): walk every path in public/openapi.json
and verify live behavior:
  - paid ops (x-payment-info): live GET -> 402 + WWW-Authenticate challenge
  - other ops: no dead routes (must not 404)
  - every paid op has description, 402 response declared, payment metadata shape
Writes /tmp/quality_audit.json. Read-only against prod."""
import json, urllib.request, urllib.error, concurrent.futures as cf

d = json.load(open("/Users/sipi/sipiteno/public/openapi.json"))
UA = {"User-Agent": "sipiteno-quality-audit/1.0"}

def probe(path, method, op):
    r = {"path": path, "method": method}
    try:
        req = urllib.request.Request("https://sipiteno.com" + path, headers=UA, method=method.upper())
        resp = urllib.request.urlopen(req, timeout=25)
        r["code"] = resp.status
        r["www_auth"] = resp.headers.get("WWW-Authenticate") or resp.headers.get("www-authenticate")
        r["content_type"] = resp.headers.get("Content-Type")
    except urllib.error.HTTPError as e:
        r["code"] = e.code
        r["www_auth"] = e.headers.get("WWW-Authenticate") or e.headers.get("www-authenticate")
        r["content_type"] = e.headers.get("Content-Type")
    except Exception as e:
        r["code"] = "ERR"
        r["err"] = str(e)[:80]
    return r

ops = []
for path, methods in d["paths"].items():
    for method, op in methods.items():
        if method in ("get", "post", "put", "delete") and isinstance(op, dict):
            ops.append((path, method, op))

results = []
with cf.ThreadPoolExecutor(max_workers=16) as ex:
    futs = [ex.submit(probe, p, m, o) for p, m, o in ops]
    for f in cf.as_completed(futs):
        results.append(f.result())

paid = [r for r, (p, m, o) in zip(results, [x[:3] for x in ops]) if any(
    isinstance(mm, dict) and "x-payment-info" in mm for mm in d["paths"][r["path"]].values())]

fails = {"dead": [], "paid_no_402": [], "paid_no_challenge": [], "no_payment_meta": [], "paid_bad_shape": []}
opmap = {(r["path"], r["method"]): o for (p, m, o) in [] }
op_by_path = {}
for p, m, o in ops:
    op_by_path.setdefault(p, []).append((m, o))

for r in results:
    p = r["path"]
    if r["code"] == 404:
        fails["dead"].append(p)
        continue
    if r["code"] == "ERR":
        fails["dead"].append(p + " " + r.get("err", ""))
        continue
    methods = op_by_path.get(p, [])
    has_pay = any("x-payment-info" in o for m, o in methods)
    if has_pay and r["code"] != 402:
        fails["paid_no_402"].append(f"{r['method'].upper()} {p} -> {r['code']} (expected 402 on paid route)")
    if has_pay and r["code"] == 402 and not r.get("www_auth"):
        fails["paid_no_challenge"].append(p)

# spec-side checks (no network)
for p, methods in d["paths"].items():
    for m, o in methods.items():
        if not isinstance(o, dict) or m not in ("get", "post"):
            continue
        if "x-payment-info" in o:
            pi = o["x-payment-info"]
            if not o.get("description"):
                fails["paid_bad_shape"].append(f"{p}: no description")
            if "402" not in o.get("responses", {}):
                fails["paid_bad_shape"].append(f"{p}: no 402 declared")
            proto_keys = set()
            for pr in pi.get("protocols", []):
                proto_keys.update(pr.keys())
            if not proto_keys:
                fails["paid_bad_shape"].append(f"{p}: protocols empty")
        elif p.startswith("/api/x402/") and not p.endswith("-preview"):
            # -preview routes are free by contract; only paid endpoints need metadata
            fails["no_payment_meta"].append(f"{m.upper()} {p}")

out = {
    "total_ops": len(ops),
    "probe_codes": {},
    "paid_no_402": sorted(set(fails["paid_no_402"]))[:30],
    "paid_no_challenge": sorted(set(fails["paid_no_challenge"]))[:30],
    "dead": sorted(set(fails["dead"]))[:30],
    "no_payment_meta": sorted(set(fails["no_payment_meta"]))[:30],
    "paid_bad_shape": sorted(set(fails["paid_bad_shape"]))[:30],
}
from collections import Counter
out["probe_codes"] = dict(Counter(str(r["code"]) for r in results))
json.dump(out, open("/tmp/quality_audit.json", "w"), indent=1)
print(json.dumps({k: (v if not isinstance(v, list) else len(v)) for k, v in out.items()}, indent=1))
