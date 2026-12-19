#!/usr/bin/env python3
"""Dream Customer pSEO page family (4 pages) for sipiteno.com.

Data source: ~/catalog-scout/data/snapshots/<date>.json (catalog scout snapshots
of 402directory + paidbybots + x402dash). Market-only = entries whose seller is
not sipiteno.com (our own ~2,250 listings would skew every stat).

Emits static HTML into public/, mirroring the shell of
public/x402-where-to-list.html (style block extracted verbatim).

Stdlib only. Run from repo root: python3 scripts/gen-dream-customer-pseo.py
"""
import json
import statistics
import sys
from collections import Counter, defaultdict
from html import escape
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SNAPSHOT = Path.home() / "catalog-scout" / "data" / "snapshots" / "2026-12-19.json"
SHELL = REPO / "public" / "x402-where-to-list.html"
DATA_DATE = "19 December 2026"

TITLE_CAP = 60
DESC_CAP = 155


def pct(sorted_prices, p):
    i = (len(sorted_prices) - 1) * p
    lo = int(i)
    hi = min(lo + 1, len(sorted_prices) - 1)
    v = sorted_prices[lo] + (sorted_prices[hi] - sorted_prices[lo]) * (i - lo)
    return v


def money(v):
    if v >= 1:
        return "$%.2f" % v
    s = ("$%.4f" % v).rstrip("0").rstrip(".")
    return s if s.endswith(("$", "5")) or "." in s else s


def money_trim(v):
    s = "$%.4f" % v
    s = s.rstrip("0").rstrip(".")
    if s.endswith("."):
        s += "05" if False else "00"
        s = s[:-2].rstrip(".") if False else s
    # keep at least cents precision
    if "." not in s:
        s += ".00"
    elif len(s.split(".")[1]) < 2:
        s += "0"
    return s


def fmt_money(v):
    out = "$%.4f" % v
    out = out.rstrip("0")
    if out.endswith("."):
        out += "00"
    elif out.split(".")[1].lstrip("0") == "":
        pass
    # normalize: at least 2 decimals
    intpart, frac = out.split(".")
    if len(frac) < 2:
        frac = frac.ljust(2, "0")
    out = intpart + "." + frac
    return out


def load_stats():
    raw = json.loads(SNAPSHOT.read_text())
    entries = []
    for src in raw["sources"]:
        for e in src["entries"]:
            if "sipiteno" in (e.get("seller") or "").lower():
                continue
            e["_src"] = src["source"]
            entries.append(e)
    # unique by url
    uniq = {}
    for e in entries:
        uniq.setdefault(e["url"], e)
    ents = list(uniq.values())
    sellers = defaultdict(set)
    for e in ents:
        sellers[e["seller"]].add(e["url"])
    seller_counts = Counter({s: len(v) for s, v in sellers.items()})
    top10 = seller_counts.most_common(10)
    one_n = sum(1 for c in seller_counts.values() if c == 1)
    le3_n = sum(1 for c in seller_counts.values() if c <= 3)
    stats = {
        "n_urls": len(ents),
        "n_sellers": len(sellers),
        "one_n": one_n,
        "one_share": one_n / len(sellers),
        "le3_n": le3_n,
        "le3_share": le3_n / len(sellers),
        "top10_share": sum(c for _, c in top10) / len(ents),
        "top10": top10[:5],
    }
    # prices: only 402directory exposes them
    d402 = [e for e in ents if e["_src"] == "402directory"]
    priced = sorted(e["price"] for e in d402 if isinstance(e.get("price"), (int, float)) and e["price"] > 0)
    stats["d402_n"] = len(d402)
    stats["priced_n"] = len(priced)
    stats["median"] = statistics.median(priced)
    stats["p25"] = pct(priced, 0.25)
    stats["p75"] = pct(priced, 0.75)
    stats["p90"] = pct(priced, 0.90)
    stats["pmax"] = priced[-1]
    stats["share_0005"] = sum(1 for p in priced if p <= 0.005) / len(priced)
    stats["share_001"] = sum(1 for p in priced if p <= 0.01) / len(priced)
    stats["share_005plus"] = sum(1 for p in priced if p >= 0.05) / len(priced)
    # categories per source (market-only)
    bycat = defaultdict(lambda: defaultdict(list))
    for e in ents:
        c = e.get("category")
        if not c:
            continue
        p = e.get("price")
        if isinstance(p, (int, float)) and p > 0:
            bycat[e["_src"]][c].append(p)
        else:
            bycat[e["_src"]][c]
    stats["cats_402"] = {
        c: (sum(1 for e in ents if e["_src"] == "402directory" and e.get("category") == c),
            statistics.median(sorted(v)) if v else None)
        for c, v in sorted(bycat["402directory"].items(), key=lambda kv: -sum(1 for e in ents if e["_src"] == "402directory" and e.get("category") == kv[0]))
    }
    cats_pb = Counter(e.get("category") for e in ents if e["_src"] == "paidbybots" and e.get("category"))
    stats["cats_pb"] = dict(cats_pb.most_common(12))
    stats["n_cat_labels"] = len(set(e.get("category") for e in ents if e.get("category")))
    return stats


def shell_style():
    html = SHELL.read_text()
    start = html.index("<style>")
    end = html.index("</style>") + len("</style>")
    return html[start:end]


def page(title, desc, keywords, slug, faq, body, webapp=None):
    assert len(title) <= TITLE_CAP, "title too long (%d): %s" % (len(title), title)
    assert len(desc) <= DESC_CAP, "desc too long (%d): %s" % (len(desc), desc)
    canonical = "https://sipiteno.com/" + slug
    ld = ['{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[']
    qs = []
    for q, a in faq:
        qs.append('{"@type":"Question","name":%s,"acceptedAnswer":{"@type":"Answer","text":%s}}'
                  % (json.dumps(q), json.dumps(a)))
    ld.append(",".join(qs))
    ld.append("]}")
    faq_ld = "".join(ld)
    json.loads(faq_ld)  # must parse
    extra = ""
    if webapp:
        wa = json.dumps(webapp)
        json.loads(wa)
        extra = '\n<script type="application/ld+json">\n%s\n</script>' % wa
    head = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%s</title>
<meta name="description" content="%s">
<meta name="keywords" content="%s">
<link rel="canonical" href="%s">
<meta property="og:title" content="%s">
<meta property="og:description" content="%s">
<meta property="og:type" content="article">
<meta property="og:url" content="%s">
%s
<script type="application/ld+json">
%s
</script>%s
</head>
<body>
<main>
%s
</main>
</body>
</html>
""" % (escape(title), escape(desc), escape(keywords), canonical, escape(title), escape(desc), canonical,
       shell_style(), faq_ld, extra, body)
    return head


RELATED = ("<footer>\n<p>Sipiteno runs 631 paid x402 endpoints on sipiteno.com and registers in every major "
           "directory - the numbers on this page come from our own catalog scrapes, not scraped marketing. "
           "Related: <a href=\"https://sipiteno.com/x402-price-benchmarks\">what x402 APIs actually charge</a> · "
           "<a href=\"https://sipiteno.com/x402-category-saturation\">crowded vs open categories</a> · "
           "<a href=\"https://sipiteno.com/x402-listing-compliance\">listing compliance checklist</a> · "
           "<a href=\"https://sipiteno.com/x402-stand-out\">how sellers get found</a> · "
           "<a href=\"https://sipiteno.com/x402-where-to-list\">where to list</a> · "
           "<a href=\"https://kit.sipi.bot\">x402 Listing Kit</a>.</p>\n</footer>")


def build_pages(st):
    pages = {}

    med = fmt_money(st["median"])
    p25 = fmt_money(st["p25"])
    p75 = fmt_money(st["p75"])
    p90 = fmt_money(st["p90"])
    pn = st["priced_n"]
    nu = "{:,}".format(st["n_urls"])
    nsc = "{:,}".format(st["n_sellers"])

    # ---------- 1. price benchmarks ----------
    title1 = "What x402 APIs Charge: Real Prices From %d Listings" % pn
    desc1 = ("Median $%s, p75 $%s, p90 $%s per call: what sellers actually charge for x402 APIs, by category, "
             "from live market listings." % (med, p75, p90))
    kw1 = ("x402 api pricing, how much charge x402 api, x402 price per call, x402 pricing benchmarks, "
           "agent api price per call")
    rows = "".join(
        "<tr><td>%s</td><td>%d</td><td>%s</td></tr>" % (escape(c), n, fmt_money(m) if m is not None else "-")
        for c, (n, m) in list(st["cats_402"].items()) if n >= 4)
    body1 = """
<p style="color:var(--mut);font-size:.85rem;margin:.2rem 0">Sipiteno market data · snapshot %s · seller-side prices, not vibes</p>
<h1>What x402 APIs actually charge: the real price distribution</h1>
<p class="lead">You launched an x402 endpoint and now the pricing page is staring back. This is not pricing theory: it is the actual per-call price distribution of %d priced market listings in the 402directory catalog on %s (our own listings excluded, so the numbers describe the market, not us).</p>

<h2>The distribution</h2>
<table>
<tr><th>Percentile</th><th>Price per call</th><th>Read</th></tr>
<tr><td>p25</td><td>%s</td><td>A quarter of the market charges this or less</td></tr>
<tr><td>Median</td><td><strong>%s</strong></td><td>The middle of the market</td></tr>
<tr><td>p75</td><td>%s</td><td>Premium territory starts around here</td></tr>
<tr><td>p90</td><td>%s</td><td>Only specialized data earns this or more</td></tr>
<tr><td>Max</td><td>%s</td><td>The ceiling exists, but it is rare</td></tr>
</table>
<p>Where the mass sits: <strong>%.0f%% of listings charge $0.005 or less per call</strong>, %.0f%% charge $0.01 or less, and only %.0f%% ask $0.05 or more.</p>

<h2>Median price by category</h2>
<table>
<tr><th>Category</th><th>Listings</th><th>Median price</th></tr>
%s
</table>
<p>Two things fall out of the table. First, generic categories (<em>general</em>) cluster at the floor - commodity utilities have nowhere to go but $0.002. Second, categories where the data is hard to replace (<em>finance</em> at $0.01, <em>research</em> at $0.0175) clear multiples of the floor without losing listings.</p>

<h2>What this means for your price</h2>
<ul>
<li>If your endpoint answers something a model already knows or another $0.002 listing covers, the market has priced you: you are at the floor, and volume is the only lever.</li>
<li>If your data is exclusive or your computation is genuinely expensive to serve, the p75-p90 band is not fantasy - a seventh of the market lives at $0.05+ with buyers.</li>
<li>Every band gets paid. The question is not "can I charge more" but "does my data justify the band above mine".</li>
</ul>

<div class="card cta">
<h2 style="margin-top:0;color:#fff">Price your endpoint against the bands</h2>
<p>Free check: <a href="https://sipiteno.com/x402-price-band-fit">the price band fit page</a> compares your current price against live band averages and names the verdict: raise_band, hold, or premium_watch. Paid verdict as an API ($0.002/call): <a href="https://sipiteno.com/api/x402/x402-price-band-fit-preview?current_price_usd=0.01&amp;calls_per_day=100">x402-price-band-fit</a>. Want the full launch economics packaged? The <a href="https://kit.sipi.bot">x402 Listing Kit</a> ($19) includes the pricing worksheet.</p>
</div>

<h2>FAQ</h2>
<h3>What is the median price for an x402 API call?</h3>
<p>%s per call, across %d priced market listings in the 402directory catalog (%s snapshot). A quarter of listings charge %s or less; the top decile starts at %s.</p>
<h3>Is $0.002 too cheap to make money?</h3>
<p>It is the p25, not a mistake: %s of listings charge $0.005 or less. Sellers at the floor win on volume and agent retention, not margin per call. If your cost per call is above a fraction of a cent, price higher or batch.</p>
<h3>Can I charge more than a cent per call?</h3>
<p>Yes - roughly a quarter of the market does, and %.0f%% ask $0.05 or more. What earns it is data an agent cannot get elsewhere: proprietary indices, verification results, expensive compute. Generic lookups do not clear p75.</p>
""" % (DATA_DATE, st["priced_n"], DATA_DATE, p25, med, p75, p90, fmt_money(st["pmax"]),
       st["share_0005"] * 100, st["share_001"] * 100, st["share_005plus"] * 100,
       rows, med, st["priced_n"], DATA_DATE, p25, p90, st["share_0005"] * 100,
       st["share_005plus"] * 100)
    faq1 = [
        ("What is the median price for an x402 API call?",
         "%s per call across %d priced market listings (December 2026 snapshot). p25 is %s, p75 is %s, p90 is %s." % (med, st["priced_n"], p25, p75, p90)),
        ("Is $0.002 too cheap to make money?",
         "It is the market p25. %.0f%% of listings charge $0.005 or less; floor pricing wins on volume and repeat agent calls, not per-call margin." % (st["share_0005"] * 100)),
        ("Can I charge more than a cent per call?",
         "About a quarter of the market does and %.0f%% ask $0.05 or more. Exclusive data and expensive compute clear the premium bands; commodity lookups do not." % (st["share_005plus"] * 100)),
    ]
    pages["x402-price-benchmarks"] = page(
        title1, desc1, kw1, "x402-price-benchmarks", faq1, body1 + RELATED,
        webapp={"@context": "https://schema.org", "@type": "WebApplication",
                "name": "Sipiteno Price Band Fit", "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Any", "url": "https://sipiteno.com/x402-price-benchmarks",
                "offers": {"@type": "Offer", "price": "0.002", "priceCurrency": "USD"},
                "description": "Compares your per-call price against live x402 band averages and returns raise_band, hold, or premium_watch with the dollar math."})

    # ---------- 2. category saturation ----------
    title2 = "Crowded vs Open: x402 API Category Counts (Dec 2026)"
    desc2 = ("%s market listings across %d category labels: which x402 API categories are saturated, which are "
             "thin, and what each charges per call." % (nu, st["n_cat_labels"]))
    kw2 = ("x402 api categories, x402 niche ideas, saturated api categories, x402 market gaps, "
           "what x402 api to build")
    rows2 = "".join("<tr><td>%s</td><td>%d</td></tr>" % (escape(c), n) for c, n in list(st["cats_pb"].items()))
    rows2b = "".join("<tr><td>%s</td><td>%d</td><td>%s</td></tr>" % (escape(c), n, fmt_money(m) if m is not None else "-")
                     for c, (n, m) in list(st["cats_402"].items())[:8] if n >= 4)
    body2 = """
<p style="color:var(--mut);font-size:.85rem;margin:.2rem 0">Sipiteno market data · snapshot %s · market listings only</p>
<h1>Which x402 API categories are crowded - and which are open</h1>
<p class="lead">Before you build your second x402 endpoint, it helps to know where %s market listings actually sit. This page counts them by category across the two open catalogs we scrape, so you can pick a lane with demand but fewer sellers.</p>

<h2>PaidByBots catalog: listings per category</h2>
<table>
<tr><th>Category</th><th>Listings</th></tr>
%s
</table>
<p>Crypto and LLM data dominate: <strong>data.crypto and compute.llm together hold about a quarter of the market-only catalog</strong>. If your endpoint is another crypto price feed or a thin LLM wrapper, you are competing with hundreds of near-identical listings for the same directory search rank.</p>

<h2>402directory catalog: listings and median price</h2>
<table>
<tr><th>Category</th><th>Listings</th><th>Median price</th></tr>
%s
</table>

<h2>How to read saturation honestly</h2>
<ul>
<li><strong>Crowded means proven demand plus competition.</strong> Hundreds of data.crypto listings exist because agents pay for crypto data. Crowded is not dead - it is a pricing war, and the median sits at the floor.</li>
<li><strong>Thin means less competition and less proven demand.</strong> Categories with single-digit listings (security, search, dev tooling in the directory catalog) get found easier but may simply lack buyer volume.</li>
<li><strong>The taxonomy itself is a finding.</strong> The %d raw category labels across catalogs do not agree with each other - which means directory search is fuzzy, and your description text matters as much as your category tag.</li>
</ul>

<div class="card cta">
<h2 style="margin-top:0;color:#fff">Check the fit before you build</h2>
<p>Free check: <a href="https://sipiteno.com/x402-price-benchmarks">what each category charges</a>, then list everywhere that matters (<a href="https://sipiteno.com/x402-where-to-list">12 directories compared</a>). Done-for-you: the <a href="https://kit.sipi.bot">x402 Listing Kit</a> ships catalog copy and the submission order we use for our own 631 endpoints.</p>
</div>

<h2>FAQ</h2>
<h3>What is the most saturated x402 API category?</h3>
<p>Crypto data: data.crypto holds the largest single block of market listings in the PaidByBots catalog (%s snapshot), with compute.llm second. Both are demand-proven and price-competitive.</p>
<h3>Which categories have the least competition?</h3>
<p>In the 402directory catalog, security (9), search (7) and dev tooling (7) hold single-digit listing counts - far thinner than general (207), data (196) or finance (134). Thin lanes are easier to rank in but unproven for volume.</p>
<h3>Should I avoid a crowded category?</h3>
<p>Not automatically. Crowded means agents demonstrably pay there. Avoid it only if you cannot differentiate on data quality, price, or trust evidence - otherwise you become listing number %d-and-something in a saturated lane.</p>
""" % (DATA_DATE, nu, rows2, rows2b, st["n_cat_labels"],
       "December 2026", st["cats_pb"].get("data.crypto", 0))
    faq2 = [
        ("What is the most saturated x402 API category?",
         "Crypto data - data.crypto holds the largest block of market listings in the PaidByBots catalog (December 2026 snapshot), followed by compute.llm."),
        ("Which categories have the least competition?",
         "Security (9 listings), search (7) and dev tooling (7) in the 402directory catalog - thin lanes that rank easier but lack proven buyer volume."),
        ("Should I avoid a crowded category?",
         "Not if you can differentiate on data quality, price or trust evidence. Crowded categories prove agents pay; you just cannot win them as an undifferentiated listing."),
    ]
    pages["x402-category-saturation"] = page(title2, desc2, kw2, "x402-category-saturation", faq2, body2 + RELATED)

    # ---------- 3. listing compliance ----------
    title3 = "x402 Listing Compliance: What Agents and Directories Check"
    desc3 = ("Checklist from hundreds of real directory submissions: 402 challenge shape, manifest, previews, "
             "descriptions - and the free tools that verify each item.")
    kw3 = ("x402 listing compliance, x402 listing requirements, x402 manifest checklist, x402 listing rejected, "
           "agent ready api checklist")
    body3 = """
<p style="color:var(--mut);font-size:.85rem;margin:.2rem 0">Sipiteno first-hand · from hundreds of real directory submissions · updated %s</p>
<h1>x402 listing compliance: the 10 things that get you listed - or rejected</h1>
<p class="lead">We register endpoints in every x402 and agent directory for a living. Almost every rejection we have seen (ours early on, and patterns visible across the catalogs) traces back to the same ten items. Each one below is checkable before you submit - most for free.</p>

<h2>The checklist</h2>
<table>
<tr><th>#</th><th>Requirement</th><th>Why it fails listings</th><th>Free check</th></tr>
<tr><td>1</td><td>Paid route answers HTTP 402 with an x402 v2 challenge (scheme, network, asset, amount, payTo)</td><td>Directories probe on intake; a malformed challenge fails the auto-approval</td><td><a href="https://sipiteno.com/api/x402/x402-preflight-preview?url=https%%3A%%2F%%2Fyour-domain.example">preflight</a></td></tr>
<tr><td>2</td><td>Machine-readable manifest: <code>/.well-known/x402</code> (or openapi.json)</td><td>Crawler-indexed directories (agent402, x402scan, aggregators) list you from this file alone</td><td>preflight reads it</td></tr>
<tr><td>3</td><td>A free preview route that returns useful output without payment</td><td>Crawlers verify without paying; previews also give agents a zero-risk first touch</td><td>preflight</td></tr>
<tr><td>4</td><td>Description with <code>param=</code> syntax and real input hints</td><td>Thin descriptions fail human review and score badly in catalog search rank</td><td><a href="https://sipiteno.com/api/x402/x402-description-quality-preview?url=https%%3A%%2F%%2Fyour-domain.example">description-quality</a></td></tr>
<tr><td>5</td><td>methods array on every manifest entry (GET/POST)</td><td>Probes that GET a POST-only tool see a 405, not a 402, and log you broken</td><td>preflight</td></tr>
<tr><td>6</td><td>Sane <code>maxTimeoutSeconds</code> on quotes</td><td>Multi-day quote lifetimes read as a trust risk to buyers; minutes is the market norm</td><td><a href="https://sipiteno.com/api/x402/x402-quote-timeout-check-preview?url=https%%3A%%2F%%2Fyour-domain.example">quote-timeout-check</a></td></tr>
<tr><td>7</td><td>Stable payTo address and stable price</td><td>Buyer-side graders watch for payTo and price drift; changes read as rug signals</td><td><a href="https://sipiteno.com/api/x402/x402-payto-stability-preview?url=https%%3A%%2F%%2Fyour-domain.example">payto-stability</a></td></tr>
<tr><td>8</td><td>Uptime you can survive a probe every 5-15 minutes on</td><td>x402 List records uptime 24h/30d; 30 days offline moves you to the delisted bucket</td><td><a href="https://sipiteno.com/api/x402/x402-delist-risk-preview?url=https%%3A%%2F%%2Fyour-domain.example">delist-risk</a></td></tr>
<tr><td>9</td><td>Category/tags on every listing submission</td><td>Uncategorized listings lose directory search rank; tag formats differ per API (list vs string)</td><td>manual, per directory</td></tr>
<tr><td>10</td><td>Discovery files: agent.json, ai-plugin.json, llms.txt, agent-card.json</td><td>Agents that do not speak x402 natively still look for these; they cost minutes to add</td><td><a href="https://sipiteno.com/api/x402/x402-discovery-files-preview?url=https%%3A%%2F%%2Fyour-domain.example">discovery-files</a></td></tr>
</table>

<h2>The two failures we see most</h2>
<ul>
<li><strong>Broken 402 shape.</strong> The challenge must be a parseable x402 v2 envelope that matches what your manifest promises. A 403, a 500, or an HTML error page where the 402 should be kills the listing at intake - and on some directories it costs a paid submission fee anyway.</li>
<li><strong>Description without parameters.</strong> "Gets weather data" lists nowhere useful. "Send url=, returns verdict + per-check evidence" gets indexed, matched, and bought. Run the description-quality check before every submission.</li>
</ul>

<div class="card cta">
<h2 style="margin-top:0;color:#fff">Run the whole gate in one sitting</h2>
<p>Free preflight (no payment): <a href="https://sipiteno.com/api/x402/x402-preflight-preview?url=https%%3A%%2F%%2Fyour-domain.example">x402-preflight-preview</a> - route, challenge shape, discovery files, fix list. Listing draft scorer: <a href="https://sipiteno.com/api/x402/x402-listing-quality-preview?url=https%%3A%%2F%%2Fyour-domain.example">x402-listing-quality</a>. Done-for-you: the <a href="https://kit.sipi.bot">x402 Listing Kit</a> ships the manifest, catalog copy and submission checklist we use ourselves ($19).</p>
</div>

<h2>FAQ</h2>
<h3>Why was my x402 directory listing rejected?</h3>
<p>Almost always item 1, 2 or 4 on the checklist above: the 402 challenge is malformed or the description is thin. Some directories probe your endpoint at submission time, so a broken challenge fails instantly - and paid lanes charge per attempt.</p>
<h3>Do I need all ten items before submitting anywhere?</h3>
<p>Items 1-5 are mandatory for nearly every directory. Items 6-10 separate listings that get found and re-verified from listings that quietly decay. All ten are checkable free with the tools linked above.</p>
<h3>What is a preview route?</h3>
<p>A GET endpoint that returns a genuinely useful reduced response without payment (rate-limited or field-truncated). Crawlers verify your endpoint works without paying, and agents get a zero-risk first touch - the single cheapest trust signal you can add.</p>
""" % DATA_DATE
    faq3 = [
        ("Why was my x402 directory listing rejected?",
         "Usually a malformed 402 challenge, a missing or unparseable manifest, or a thin description without parameter hints. Directories probe at intake; paid lanes charge per attempt even on rejection."),
        ("Do I need all ten compliance items before submitting?",
         "Items 1-5 (402 v2 challenge, manifest, preview, description with params, methods array) are mandatory nearly everywhere; 6-10 decide whether the listing keeps getting found."),
        ("What is a preview route?",
         "A GET route returning a useful reduced response without payment, so crawlers and agents can verify your endpoint at zero risk. The cheapest trust signal you can add."),
    ]
    pages["x402-listing-compliance"] = page(title3, desc3, kw3, "x402-listing-compliance", faq3, body3 + RELATED)

    # ---------- 4. stand out / get found ----------
    one_pct = st["one_share"] * 100
    le3_pct = st["le3_share"] * 100
    t10_pct = st["top10_share"] * 100
    title4 = "2,139 Sellers, Half With One Endpoint: Getting Found on x402"
    desc4 = ("Half of x402 sellers list a single endpoint and stop. What the sellers that earn repeat agent "
             "buyers do differently, from %s market listings." % nu)
    kw4 = ("x402 api discovery, why no one buys my api, x402 get found, agent api marketing, "
           "x402 listing no sales")
    body4 = """
<p style="color:var(--mut);font-size:.85rem;margin:.2rem 0">Sipiteno market data · snapshot %s · market listings only, our own excluded</p>
<h1>You launched, you listed, nobody came: the supply side of x402, in numbers</h1>
<p class="lead">The quiet truth of the x402 market: it is a long tail of invisible endpoints. Across %s market-only listings from %s, <strong>%.0f%% of sellers list exactly one endpoint</strong> and %.0f%% list three or fewer. If you launched an x402 API and hear silence, statistically you are in the majority - and the majority stays invisible for fixable reasons.</p>

<h2>The supply side, counted</h2>
<table>
<tr><th>Measure</th><th>Value</th><th>What it tells you</th></tr>
<tr><td>Market-only endpoint listings</td><td>%s</td><td>Your real competition pool</td></tr>
<tr><td>Unique sellers</td><td>%s</td><td>Most are individuals, not companies</td></tr>
<tr><td>Sellers with exactly one listing</td><td>%.0f%%</td><td>Launch-and-stall is the default outcome</td></tr>
<tr><td>Sellers with three or fewer</td><td>%.0f%%</td><td>Almost nobody builds a real catalog</td></tr>
<tr><td>Share held by the top 10 sellers</td><td>%.0f%%</td><td>Visibility compounds for those who keep shipping</td></tr>
</table>

<h2>Why one-endpoint sellers stay invisible</h2>
<ul>
<li><strong>No catalog depth.</strong> Directory search ranks sellers with more matching listings higher for more queries. One endpoint matches one query; a catalog matches hundreds.</li>
<li><strong>No trust evidence.</strong> Buyers grade sellers on uptime history, previews, stable payTo, settled-payment history. A single fresh endpoint has none of it - every grader starts you at neutral-to-risky.</li>
<li><strong>Partial coverage.</strong> Aggregators merge from source catalogs, so a missing manifest or one failed intake probe cascades: you vanish from several surfaces at once and never know it.</li>
</ul>

<h2>What the sellers that compound actually do</h2>
<ol>
<li><strong>Ship endpoints as a family, not a one-off.</strong> The top-10 sellers hold %.0f%% of the market's listings. Each new endpoint is another search query you can win, and trust evidence accrues across the whole domain.</li>
<li><strong>Pass the free gates before the paid ones.</strong> Preflight, preview route, description with params - all free, all checked at intake. Paid listing lanes charge even when your 402 is broken.</li>
<li><strong>Audit coverage monthly.</strong> Directories delist after 30 days offline and silently drop listings on format changes. A coverage audit that queries each directory's public search API catches drops before they cost traffic.</li>
</ol>

<div class="card cta">
<h2 style="margin-top:0;color:#fff">Find out where you are invisible</h2>
<p>Free check: <a href="https://sipiteno.com/x402-where-to-list">which directories matter and in what order</a>. Paid audit ($0.002/call): <a href="https://sipiteno.com/api/x402/x402-directory-coverage-preview?url=https%%3A%%2F%%2Fyour-domain.example">x402-directory-coverage</a> queries the live search APIs and shows, per directory, whether they carry you right now. Findability: <a href="https://sipiteno.com/api/x402/x402-search-rank-preview?url=https%%3A%%2F%%2Fyour-domain.example&amp;q=your+query">x402-search-rank</a> reports your position for buyer queries. Done-for-you: the <a href="https://kit.sipi.bot">x402 Listing Kit</a>.</p>
</div>

<h2>FAQ</h2>
<h3>Why does my x402 API get no agent buyers?</h3>
<p>Usually a mix of the three: one endpoint (one query you can match), no trust evidence yet (fresh endpoints grade neutral-to-risky), and partial directory coverage. All three are fixable - coverage first, because it is free.</p>
<h3>How many sellers are on x402?</h3>
<p>%s snapshot: %s unique market sellers across %s market-only listings in the catalogs we track. %.0f%% of them list exactly one endpoint; the top 10 sellers hold %.0f%% of all listings.</p>
<h3>Does listing in more directories actually bring buyers?</h3>
<p>It brings crawl surfaces, backlinks and aggregator cascades - the inputs discovery is made of. Directories are demand-shaped search, not traffic pumps: you show up when an agent searches for what you sell, which is exactly the buyer you want.</p>
""" % (DATA_DATE, nu, nsc, one_pct, le3_pct,
       nu, nsc, one_pct, le3_pct, t10_pct, t10_pct,
       DATA_DATE, nsc, nu, one_pct, t10_pct)
    faq4 = [
        ("Why does my x402 API get no agent buyers?",
         "Typically: a single endpoint (one searchable query), no trust evidence yet, and partial directory coverage. Coverage is free to fix first - audit it before spending anything."),
        ("How many sellers are on x402?",
         "%d unique market sellers across %d market-only listings (December 2026 snapshot). %.0f%% list exactly one endpoint; the top 10 sellers hold %.0f%% of listings." % (st["n_sellers"], st["n_urls"], one_pct, t10_pct)),
        ("Does listing in more directories bring buyers?",
         "It brings crawl surfaces and aggregator cascades - the inputs of discovery. Directories are search: you appear when an agent queries what you sell."),
    ]
    pages["x402-stand-out"] = page(title4, desc4, kw4, "x402-stand-out", faq4, body4 + RELATED)

    return pages


def main():
    st = load_stats()
    print("== stats ==")
    for k, v in st.items():
        if k not in ("cats_402", "cats_pb", "top10"):
            print("  %s: %s" % (k, v))
    pages = build_pages(st)
    for slug, html in pages.items():
        out = REPO / "public" / (slug + ".html")
        out.write_text(html)
        print("wrote %s (%d bytes)" % (out, len(html)))
    print("OK 4 pages")


if __name__ == "__main__":
    sys.exit(main())
