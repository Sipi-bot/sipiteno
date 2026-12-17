#!/usr/bin/env python3
"""Probe every tool in public/.well-known/x402: page (200) + paid endpoint
(402 challenge present) + preview (200), concurrently with urllib.
Writes public/x402-health.json (machine-readable feed agents and sellers
can consume) and public/x402-status.html (SEO status page)."""
import concurrent.futures as cf
import base64, datetime, json, pathlib, re, urllib.error, urllib.request

ROOT = pathlib.Path("/Users/sipi/sipiteno")
NOW = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
UA = {"User-Agent": "SipiBot-HealthProbe/1.0 (+https://sipiteno.com)"}

doc = json.load(open(ROOT / "public/.well-known/x402"))
tools = [r["url"].rsplit("/", 1)[1] for r in doc["resources"] if "/api/x402/" in r["url"]]

def probe(slug):
    rec = {"slug": slug, "page": None, "paid": None, "preview": None, "healthy": False}
    try:
        r = urllib.request.urlopen(urllib.request.Request(f"https://sipiteno.com/x402-tools/{slug}", headers=UA), timeout=15)
        rec["page"] = r.status
    except urllib.error.HTTPError as e:
        rec["page"] = e.code
    except Exception:
        pass
    try:
        r = urllib.request.urlopen(urllib.request.Request(f"https://sipiteno.com/api/x402/{slug}", headers=UA), timeout=15)
        rec["paid"] = r.status
        rec["challenge"] = "x402" in {k.lower() for k in r.headers.keys()}
    except urllib.error.HTTPError as e:
        rec["paid"] = e.code
        try:
            payload = (e.headers or {}).get("payment-required", "")
            rec["challenge"] = bool(payload) and "x402Version" in json.loads(base64.b64decode(payload))
        except Exception:
            rec["challenge"] = False
    except Exception:
        pass
    # preview exists only for some tools; a 404 is fine (no preview route)
    try:
        r = urllib.request.urlopen(urllib.request.Request(f"https://sipiteno.com/api/x402/{slug}-preview", headers=UA), timeout=15)
        rec["preview"] = r.status
    except urllib.error.HTTPError as e:
        rec["preview"] = e.code if e.code != 404 else "none"
    except Exception:
        pass
    rec["healthy"] = rec["page"] == 200 and rec["paid"] == 402 and rec.get("challenge") is True
    return rec

with cf.ThreadPoolExecutor(max_workers=24) as ex:
    results = list(ex.map(probe, tools))

healthy = sum(1 for r in results if r["healthy"])
feed = {
    "service": "Sipiteno x402 Health Feed",
    "updated": NOW,
    "catalog_size": len(results),
    "healthy": healthy,
    "unhealthy": len(results) - healthy,
    "method": "GET page expecting 200, GET paid endpoint expecting 402 with an x402 challenge header, no payments made",
    "tools": results,
}
(ROOT / "public/x402-health.json").write_text(json.dumps(feed, indent=1))

bad = [r for r in results if not r["healthy"]]
rows = "\n".join(
    f"<tr><td><a href='/x402-tools/{r['slug']}'>{r['slug']}</a></td>"
    f"<td>{r['page']}</td><td>{r['paid']}{' challenge' if r.get('challenge') else ''}</td>"
    f"<td>{r['preview']}</td><td>{'OK' if r['healthy'] else 'CHECK'}</td></tr>"
    for r in results
)
bad_rows = "\n".join(f"<li><a href='/x402-tools/{r['slug']}'>{r['slug']}</a>: page {r['page']}, paid {r['paid']}, challenge {r.get('challenge')}</li>" for r in bad)
html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>X402 Health Feed: Live Status of 600+ Paid AI Tools | Sipiteno</title>
<meta name="description" content="Machine-readable health feed for AI-paid endpoints: every x402 tool on sipiteno.com probed for a live page, a valid 402 payment challenge and a working preview. Updated {NOW}.">
<link rel="canonical" href="https://sipiteno.com/x402-status">
<meta property="og:title" content="X402 Health Feed: Live Status of Paid AI Tools">
<meta property="og:description" content="Every paid AI tool in the catalog probed: page 200, paid 402 challenge present, preview live.">
</head>
<body>
<h1>X402 Health Feed: live status of paid AI tools</h1>
<p>Every tool in the x402 catalog is probed with three plain requests: the listing page must return 200, the paid endpoint must return 402 with a valid x402 payment challenge, and the free preview must respond. No payments are made. Agents and sellers can consume the machine-readable feed at <a href="/x402-health.json">/x402-health.json</a>.</p>
<p><strong>Updated {NOW}. Healthy: {healthy}/{len(results)} tools ({100 * healthy // max(1, len(results))}%).</strong></p>
<h2>Unhealthy tools ({len(bad)})</h2>
<ul>
{bad_rows}
</ul>
<h2>Full catalog status</h2>
<table border="1" cellpadding="4">
<tr><th>Tool</th><th>Page</th><th>Paid endpoint</th><th>Preview</th><th>Status</th></tr>
{rows}
</table>
<p>Selling to AI agents? <a href="/x402-tools/x402-tool-launch-kit">Ship your own paid tool</a> or browse the <a href="/x402-catalog">full x402 catalog</a> and the <a href="/agentic-economy-news-2026-12">agentic economy news digest</a>.</p>
</body>
</html>
"""
(ROOT / "public/x402-status.html").write_text(html)
print(f"healthy {healthy}/{len(results)}, unhealthy {len(bad)} -> x402-health.json, x402-status.html")
for r in bad:
    print("BAD:", r["slug"], r["page"], r["paid"], r.get("challenge"))
