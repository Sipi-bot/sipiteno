#!/usr/bin/env python3
# preview-coverage-sweep.py - completes the 100% live preview verification
# for sipiteno.com one hourly quota window at a time. Reads
# preview-coverage.json ({"verified": [slug,...]}), sweeps slugs not yet in it
# (max 100 per run: our preview DoS-guard allows 120/h per IP), appends
# verified ones, and writes a status line. Contract: HTTP 200 + JSON object
# with a "result" or "error" key.
import json, subprocess, sys, os, time, concurrent.futures

BASE = os.path.expanduser("~/sipiteno")
COV = os.path.join(BASE, "preview-coverage.json")
MANIFEST = os.path.join(BASE, "public/.well-known/x402")

wk = json.load(open(MANIFEST))
res = wk.get("resources", wk) if isinstance(wk, dict) else wk
all_slugs = sorted(set(r["url"].rsplit("/", 1)[-1] for r in res if "/api/x402/" in r["url"]))

cov = {"verified": []}
if os.path.exists(COV):
    cov = json.load(open(COV))
done = set(cov["verified"])
todo = [s for s in all_slugs if s not in done][:100]

def check(slug):
    url = f"https://sipiteno.com/api/x402/{slug}-preview"
    out = subprocess.run(["curl", "-s", "-m", "20", "-w", "\n%{http_code}", url], capture_output=True, text=True).stdout
    body, code = out.rsplit("\n", 1)
    if code != "200":
        return (slug, f"http_{code}")
    try:
        d = json.loads(body)
    except Exception:
        return (slug, "bad_json")
    if isinstance(d, dict) and ("result" in d or "error" in d):
        return (slug, "ok")
    return (slug, "contract_violation")

bad, newly = [], 0
for i in range(0, len(todo), 25):
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for slug, status in ex.map(check, todo[i:i + 25]):
            if status == "ok":
                done.add(slug); newly += 1
            else:
                bad.append((slug, status))
    time.sleep(6)

cov["verified"] = sorted(done)
cov["last_run"] = time.strftime("%Y-%m-%d %H:%M %Z")
json.dump(cov, open(COV, "w"), indent=1)
print(f"coverage: {len(done)}/{len(all_slugs)} verified (+{newly} this run)")
for s, r in bad:
    print(" -", s, r)
if bad:
    sys.exit(1)
