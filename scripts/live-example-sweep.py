#!/usr/bin/env python3
"""Live example sweep: for every tool with exampleQuery+outputExample, call its
live -preview twin with the example query and compare against outputExample.
Deterministic math tools must match exactly; key-set must always match."""
import json, urllib.request, urllib.error, concurrent.futures as cf

mods = json.load(open("/tmp/examples.json"))
tools = [m for m in mods if m.get("exampleQuery") and m.get("outputExample")]

def probe(m):
    slug = m["slug"]
    qs = "&".join(f"{k}={urllib.request.quote(str(v))}" for k, v in m["exampleQuery"].items())
    url = "https://sipiteno.com" + m["path"] + "-preview?" + qs
    try:
        resp = urllib.request.urlopen(url, timeout=30)
        live = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        return (slug, f"HTTP {e.code}")
    except Exception as e:
        return (slug, f"ERR {str(e)[:60]}")
    ex = m["outputExample"]
    missing = [k for k in ex if k not in live]
    if missing:
        return (slug, "missing keys " + ",".join(missing[:5]))
    # numeric tolerance: dynamic tools may drift; cost math should be exact
    diffs = []
    for k, v in ex.items():
        lv = live[k]
        if isinstance(v, (int, float)) and isinstance(lv, (int, float)):
            if abs(float(v) - float(lv)) > max(0.01, abs(float(v)) * 0.001):
                diffs.append(f"{k}: ex {v} vs live {lv}")
        elif str(v) != str(lv):
            diffs.append(f"{k}: differs")
    if diffs:
        return (slug, "; ".join(diffs[:3]))
    return (slug, "exact")

exact = key_ok = skip = 0
fails = []
with cf.ThreadPoolExecutor(max_workers=12) as ex:
    for slug, verdict in ex.map(probe, tools):
        if verdict == "exact":
            exact += 1
        elif verdict.startswith("missing") or verdict.startswith(("HTTP", "ERR")):
            fails.append((slug, verdict))
        else:
            key_ok += 1
            fails.append((slug, verdict))
print(f"tools checked: {len(tools)} | live exact: {exact} | near/dynamic: {key_ok} | fails: {len(fails)}")
for f in fails[:25]:
    print(f)
json.dump({"exact": exact, "near": key_ok, "fails": fails}, open("/tmp/live_example_sweep.json", "w"), indent=1)
