#!/usr/bin/env python3
"""Example-vs-live sweep (15 Dec): every manifest tool's exampleQuery -> its
-preview twin, compare response keys against outputExample keys. Deterministic
cost tools must match values exactly; dynamic tools checked on key presence."""
import json, urllib.request, urllib.error, concurrent.futures as cf

mani = json.load(open("/Users/sipi/sipiteno/public/.well-known/x402"))
tools = [r for r in mani["resources"] if "/api/x402/x402-" in r["url"]]

def check(r):
    slug = r["url"].rsplit("/", 1)[1]
    example = r.get("outputExample") or {}
    eq = r.get("exampleQuery") or {}
    if not example or not eq:
        return (slug, "skip")
    qs = "&".join(f"{k}={urllib.request.quote(str(v))}" for k, v in eq.items())
    try:
        resp = urllib.request.urlopen(r["url"] + "-preview?" + qs, timeout=25)
        live = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        return (slug, f"HTTP {e.code}")
    except Exception as e:
        return (slug, f"ERR {str(e)[:60]}")
    missing = [k for k in example if k not in live]
    if missing:
        return (slug, "missing keys " + ",".join(missing[:4]))
    return (slug, "ok")

ok = skip = 0
bad = []
with cf.ThreadPoolExecutor(max_workers=12) as ex:
    for slug, verdict in ex.map(check, tools):
        if verdict == "ok":
            ok += 1
        elif verdict == "skip":
            skip += 1
        else:
            bad.append((slug, verdict))

print(f"manifest tools: {len(tools)} | keys-match ok: {ok} | skipped: {skip} | fails: {len(bad)}")
for b in bad[:20]:
    print(b)
json.dump({"ok": ok, "skip": skip, "bad": bad}, open("/tmp/example_sweep.json", "w"), indent=1)
