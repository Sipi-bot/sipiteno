#!/usr/bin/env python3
"""Generate CBP-2023 market-size pages for sipiteno.com/research-list.

Idempotent: every write is deterministic (sorted records, marker-block
replacement), so running twice yields byte-identical output.

Stdlib only. No commit, no deploy.
"""
from __future__ import annotations

import csv
import html
import io
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "public")
DATA = os.path.join(ROOT, "data", "cbp-local-service-2023.json")
LASTMOD = "2026-11-25"

with open(DATA, encoding="utf-8") as f:
    D = json.load(f)

TRADES = D["trades"]
US = D["us"]
PAGES = D["pages"]
SLUGS = ["hvac", "roofing", "electrical", "painting", "landscaping", "cleaning", "pest-control"]
ALL_SLUGS = SLUGS + ["plumbing"]
MSA_AREAS = sorted({p["area"] for p in PAGES if p["kind"] == "msa"})

esc = html.escape


def page_path(slug: str, area: str) -> str:
    return os.path.join(PUB, "research-list", slug, area, "index.html")


def exists(slug: str, area: str) -> bool:
    return os.path.exists(page_path(slug, area))


def metro(area_name: str) -> str:
    m = re.match(r"^([^,]+),\s*(.+)$", area_name)
    if not m:
        return area_name
    city = re.split(r"-", m.group(1))[0].strip()
    return f"{city}, {m.group(2)}"


def label(slug: str) -> str:
    if slug == "hvac":
        return "HVAC and plumbing"
    return TRADES[slug]["plain"].capitalize()


def fmt(n) -> str:
    return f"{n:,}"


def money_m_b(payroll_k) -> str:
    usd = payroll_k * 1000
    if usd >= 1e9:
        return f"${usd / 1e9:.1f} billion"
    return f"${usd / 1e6:.1f} million"


def pct_int(a, b) -> int:
    return round(a / b * 100)


def pct_1(a, b) -> str:
    return f"{a / b * 100:.1f}"


STYLE_TABLES = (
    '<style data-sipiteno-fleet="tables">table.cbp{border-collapse:collapse;margin:1em 0;font-size:.95rem}'
    "table.cbp th,table.cbp td{border:1px solid #e2e8f0;padding:6px 10px;text-align:left}"
    "table.cbp th{background:#f7f9fc}</style>"
)


def table(rows_html: str) -> str:
    return f'<div style="overflow-x:auto"><table class="cbp">{rows_html}</table></div>'


# ---------------------------------------------------------------- template bits

CTA = (
    '<div class="cta"><p><strong>$50 per 100 rows, one niche, one city</strong> (up to 5 lists per order). '
    'Pay by PayPal or by card via Stripe.</p>\n'
    '<a class="btn primary" href="mailto:sales@sipiteno.com?subject=10-row%20sample">Get 10 free rows first</a>'
    '<a class="btn secondary" href="https://buy.stripe.com/28EfZggVt04U7kq3jG0x21e" target="_blank" rel="noopener">Buy now — $50 per 100 rows</a>\n'
    '<p class="small">Email sales@sipiteno.com with the niche and city, subject "10-row sample". '
    "I'll email this address about this order only. I will not add you to a mailing list. "
    'Card checkout via Stripe.</p></div>'
)

HEAD_STYLE = re.search(
    r'<style data-sipiteno-fleet="base">.*?</style>',
    open(os.path.join(PUB, "research-list", "roofing", "hillsborough-fl", "index.html"), encoding="utf-8").read(),
    re.S,
).group(0)

NAV = '<nav class="top" aria-label="Main"><a href="/">Sipiteno</a><a href="/research-list">Research list ($50)</a><a href="/research-list/niches">All niches</a><a href="/contact">Contact</a></nav>'

HOW_BUILT = (
    "<h2>How the list is built</h2>\n"
    "<p>The method is the same on every Sipiteno list: each business is checked on its own public website, "
    "and each row records exactly what that site showed on the day it was checked.</p>"
    "<ul><li>Business name, trade, town and state</li>"
    "<li>Public phone and public email, only when they appear on the company&#x27;s own site — "
    "otherwise the cell is left blank</li>"
    "<li>Website, and the source URL the row was checked against</li>"
    "<li>Whether the site shows online booking or chat</li>"
    "<li>A short caller note</li><li>The date the row was checked</li></ul>\n"
    "<p>Full offer, FAQ and ordering: <a href=\"/research-list\">research list — $50 per 100 rows</a>.</p>\n"
    '<p class="small">This is a researched list of publicly listed businesses. It is not a list of people '
    "who asked for a quote, and it is not a promise that any business will answer or buy. How you contact "
    "anyone on the list is your responsibility (including US outreach rules such as TCPA and CAN-SPAM). "
    "Not for bulk scraping, spam or auto-dialers.</p>"
)

FAQ = (
    "<details><summary>Is this a lead list of people waiting for my call?</summary><p>No. It is public "
    "business research on local companies. These are businesses, not people who asked for a quote, and "
    "nothing promises anyone answers or buys. How you contact anyone is your responsibility, including US "
    "rules such as TCPA and CAN-SPAM.</p></details>\n"
    "<details><summary>How current is the data?</summary><p>Each row carries the date it was checked, and "
    "each check is made against the business&#x27;s own public website with the source URL kept in the "
    "row.</p></details>\n"
    "<details><summary>What do I get before I pay?</summary><p>A free 10-row sample from your actual target "
    'area. Email sales@sipiteno.com with your niche and city, subject line 10-row sample.</p></details>\n'
    "<details><summary>What does it cost and how do I pay?</summary><p>$50 per 100 rows, up to 5 lists per "
    "order. Payment is by PayPal or by card via Stripe.</p></details>"
)

FOOTER = (
    "<footer><a href=\"/research-list\">US local-service research lists</a> · "
    '<a href="/research-list/niches">Niches and buyers</a> · <a href="/privacy">Privacy</a> · '
    '<a href="/terms">Terms</a><br>Sipiteno Ltd, Larnaca, Cyprus · sales@sipiteno.com</footer>'
)


def breadcrumbs(items):
    el = ",".join(
        json.dumps(
            {"@type": "ListItem", "position": i + 1, "name": name, "item": "https://sipiteno.com" + url},
            ensure_ascii=False,
        )
        for i, (name, url) in enumerate(items)
    )
    return (
        '<script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList",'
        f'"itemListElement":[{el}]}}</script>'
    )


def source_box(rec, scope_word: str) -> str:
    naics = rec["naics"]
    return (
        f'<p class="small">Source: US Census Bureau, County Business Patterns 2023 (released 2025), '
        f"NAICS {esc(naics)}, metro definitions from OMB (July 2023). CBP counts establishments with paid "
        "employees; owner-only businesses with no payroll (nonemployer firms) are not included. Census adds noise to protect "
        f"confidentiality, so small counts are approximate. Data files: "
        f'<a href="https://www2.census.gov/programs-surveys/cbp/datasets/2023/">'
        f"https://www2.census.gov/programs-surveys/cbp/datasets/2023/</a>. "
        f'More: <a href="/research-list/markets">market size for all metros and trades</a> '
        f'(<a href="/research-list/markets/cbp-2023-local-service-counts.csv">CSV</a>). '
        f"Counts shown are for the {scope_word}.</p>"
    )


def how_many_section(rec: dict, slug: str) -> str:
    """'How many' H2 + paragraph + size table + payroll line + US share."""
    t = TRADES[slug]
    plain = "HVAC and plumbing" if slug == "hvac" else esc(t["plain"])
    area_name = esc(rec["area_name"])
    is_msa = rec["kind"] == "msa"
    scope = "metro area" if is_msa else "county"
    est = rec["est"]
    emp = rec.get("emp")
    payroll_k = rec.get("payroll_k")
    us = US[rec["naics"]]

    if slug == "plumbing":
        naics_note = "plumbing, heating and air-conditioning contractors (Census counts plumbing and HVAC together)"
    else:
        naics_note = esc(t["census_label"])

    parts = [
        f"The US Census Bureau's County Business Patterns counts {fmt(est)} establishments in NAICS "
        f'{esc(rec["naics"])} ({naics_note}) ' + (f'in the {area_name} metro area' if is_msa else f'in {area_name}') + ' for 2023.'
    ]
    if slug == "hvac":
        parts.append(
            " Census uses one code for plumbing, heating and air-conditioning contractors, so this "
            "count includes plumbing firms as well as HVAC firms; it cannot be split between the two."
        )
    if emp is not None and payroll_k is not None:
        parts.append(
            f" Together they report {fmt(emp)} paid employees and {money_m_b(payroll_k)} in annual payroll."
        )
    p1 = "".join(parts)

    rows = "".join(
        f"<tr><td>{name}</td><td>{fmt(rec[key])}</td><td>{pct_int(rec[key], est)}%</td></tr>"
        for name, key in [
            ("Fewer than 5", "lt5"),
            ("5–9", "e5_9"),
            ("10–19", "e10_19"),
            ("20–49", "e20_49"),
            ("50 or more", "e50p"),
        ]
    )
    size_tbl = table(
        f"<tr><th>Establishments by number of employees</th><th>Count</th><th>Share</th></tr>{rows}"
    )

    out = [
        f"<h2>How many {plain} businesses are in the {area_name} {scope if is_msa else ''}</h2>".rstrip()
    ]
    # Clean H2 wording: metro -> "in the <name> metro area?" ; county -> "in <name>?"
    if is_msa:
        h2 = f"<h2>How many {plain} businesses are in the {esc(metro(rec['area_name']))} area?</h2>"
    else:
        h2 = f"<h2>How many {plain} businesses are in {area_name}?</h2>"
    out = [h2, f"<p>{p1}</p>", size_tbl]

    metro_pay = None
    if payroll_k is not None and emp:
        metro_pay = round(payroll_k * 1000 / emp / 100) * 100
        us_pay = round(US[rec["naics"]]["payroll_k"] * 1000 / US[rec["naics"]]["emp"] / 100) * 100
        out.append(
            f"<p>Average annual payroll per employee: ${fmt(metro_pay)} in this {scope}, against "
            f"${fmt(us_pay)} for the US as a whole.</p>"
        )
    out.append(
        f'<p>This {scope} holds {pct_1(est, us["est"])}% of the {fmt(us["est"])} US establishments '
        "in this industry.</p>"
    )
    return "\n".join(out)


def covers_section(rec: dict, slug: str) -> str:
    scope = "metro" if rec["kind"] == "msa" else "county"
    plain = esc(TRADES[slug]["plain"])
    est = rec["est"]
    lt5 = rec["lt5"]
    return (
        f"<h2>What a 100-row list covers here</h2>\n"
        + (f"<p>A 100-row list is about {pct_1(100, est)}% of the {fmt(est)} establishments counted here, so "
        f"you choose which part of the {scope} and which kind of shop to start with (for example the "
        f"{fmt(lt5)} establishments with fewer than 5 employees" + (", or a single county" if scope == "metro" else "") + ").</p>"
        if est >= 300 else
        f"<p>Census counts {fmt(est)} establishments with paid employees here. "
        + ("That is fewer than 100, so a full 100-row list for this trade needs a wider area, such as neighbouring counties. " if est < 100 else
           f"A 100-row list would cover a large share of them, so it is worth naming neighbouring areas too. ")
        + "Ask for the free 10-row sample first to see what the area holds.</p>")
    )


def county_section(rec: dict) -> str:
    counties = rec.get("counties") or []
    if not counties:
        return ""
    cs = sorted(counties, key=lambda c: (-c["est"], c["county"]))
    rows = "".join(
        f"<tr><td>{esc(c['county'])}</td><td>{fmt(c['est'])}</td><td>{fmt(c['lt5'])}</td></tr>"
        for c in cs[:8]
    )
    out = ["<h2>By county</h2>", table(
        "<tr><th>County</th><th>Establishments</th><th>Fewer than 5 employees</th></tr>" + rows
    )]
    rest = sum(c["est"] for c in cs[8:])
    if rest:
        out.append(f"<p>Other counties in the metro: {fmt(rest)} establishments.</p>")
    return "\n".join(out)


def compare_section(rec: dict, slug: str) -> str:
    rows = []
    peers = [p for p in PAGES if p["slug"] == slug and p["kind"] == "msa"]
    for p in sorted(peers, key=lambda r: (-r["est"], r["area"])):
        name = metro(p["area_name"])
        cell = f'<a href="/research-list/{esc(slug)}/{esc(p["area"])}">{esc(name)}</a>' if exists(slug, p["area"]) else esc(name)
        bold = p["area"] == rec["area"]
        row = "<tr><td>{}</td><td>{}</td><td>{}%</td></tr>".format(
            f"<strong>{cell}</strong>" if bold else cell,
            fmt(p["est"]),
            pct_int(p["lt5"], p["est"]),
        )
        rows.append(row)
    return (
        '<h2>Compared with other metros on this site</h2>\n'
        + table("<tr><th>Metro</th><th>Establishments</th><th>Fewer than 5 employees</th></tr>" + "".join(rows))
    )


# ---------------------------------------------------------------- A) new pages

def build_new_page(rec: dict) -> str:
    slug, area = rec["slug"], rec["area"]
    t = TRADES[slug]
    name = label(slug)
    m = metro(rec["area_name"])
    plain = t["plain"]
    kind_word = "company list" if slug in ("cleaning", "landscaping", "pest-control") else "contractor list"
    est = rec["est"]

    title = f"{name} {kind_word}, {m}: {fmt(est)} businesses | Sipiteno"
    desc = (
        f"{fmt(est)} {'HVAC and plumbing' if slug == 'hvac' else plain} businesses in the {rec['area_name']} metro (Census CBP 2023). "
        "Get 100 checked rows for $50, start with 10 free sample rows."
    )
    url = f"https://sipiteno.com/research-list/{slug}/{area}"
    bc = breadcrumbs([
        ("Home", "/"),
        ("Research list", "/research-list"),
        (f"{name} research list", f"/research-list/{slug}"),
        (f"{name}: {m}", f"/research-list/{slug}/{area}"),
    ])

    intro = (
        f"<p>A researched spreadsheet of 100 {esc(plain)} companies in the {esc(m)} metro, or in any niche "
        "and city you name instead. Every row is checked against the company&#x27;s own public website and "
        "keeps the source URL, so nothing in the list is anonymous.</p>"
    )
    offer = (
        "<p>You can get a free 10-row sample first: email sales@sipiteno.com with your niche and city, "
        "subject line 10-row sample. The price is $50 per 100 rows, up to 5 lists per order, paid by "
        "PayPal or by card via Stripe.</p>"
    )

    body = [
        "<!doctype html>",
        '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
        f"<title>{esc(title)}</title>",
        f'<meta name="description" content="{esc(desc)}">',
        f'<link rel="canonical" href="{url}">',
        '<meta name="robots" content="index,follow">',
        f'<meta property="og:title" content="{esc(title.split(" | Sipiteno")[0])}">'
        f'<meta property="og:description" content="{esc(desc)}">'
        f'<meta property="og:url" content="{url}">'
        '<meta property="og:type" content="website">'
        '<meta property="og:image" content="https://sipiteno.com/og-card-v2.png">',
        '<link rel="icon" href="/favicon.png">',
        HEAD_STYLE,
        STYLE_TABLES,
        bc,
        '<script data-sipiteno-fleet="posthog"></script>',
        f'</head><body>\n{NAV}',
        f'<div class="crumbs"><a href="/">Home</a> › <a href="/research-list">Research list</a> › '
        f'<a href="/research-list/{esc(slug)}">{esc(name)} research list</a> › {esc(name)}: {esc(m)}</div>',
        "<main>",
        f"<h1>{esc(name)} businesses in the {esc(m)} metro: market size and a checked list</h1>",
        intro,
        offer,
        CTA,
        how_many_section(rec, slug),
    ]
    if rec["kind"] == "msa":
        c = county_section(rec)
        if c:
            body.append(c)
    body.append(covers_section(rec, slug))
    body.append(compare_section(rec, slug))
    body.append(source_box(rec, "metro area"))
    body.append(HOW_BUILT)
    body.append("<h2>Questions</h2>")
    body.append(FAQ)
    body.append(CTA)

    # Other lists: trade hub, the other 6 trades in this metro, markets, niches. No dupes.
    seen = set()
    links = []

    def add(href: str, text: str):
        if href not in seen:
            seen.add(href)
            links.append(f'<li><a href="{esc(href)}">{esc(text)}</a></li>')

    add(f"/research-list/{slug}", f"{name} research list")
    for s in SLUGS:
        if s != slug:
            add(f"/research-list/{s}/{area}", f"{label(s)}: {m}")
    add("/research-list/markets", "Market size for all metros and trades")
    add("/research-list/niches", "All niches and buyers")
    body.append('<h2>Other lists</h2><ul class="links">' + "".join(links) + "</ul>")
    body.append("</main>")
    body.append(FOOTER)
    body.append("</body></html>")
    return "\n".join(body) + "\n"


# ------------------------------------------------------- B) enrich existing pages

MARKET_START = "<!-- cbp-market:start -->"
MARKET_END = "<!-- cbp-market:end -->"


def market_block(rec: dict, slug: str) -> str:
    scope = "metro area" if rec["kind"] == "msa" else "county"
    parts = [
        MARKET_START,
        how_many_section(rec, slug),
        covers_section(rec, slug),
        source_box(rec, scope),
        MARKET_END,
    ]
    return "\n".join(parts)


def enrich_existing(rec: dict) -> bool:
    path = page_path(rec["slug"], rec["area"])
    with open(path, encoding="utf-8") as f:
        html_text = f.read()
    orig = html_text
    block = market_block(rec, rec["slug"])

    if MARKET_START in html_text and MARKET_END in html_text:
        html_text = re.sub(
            re.escape(MARKET_START) + r".*?" + re.escape(MARKET_END),
            lambda _m: block,
            html_text,
            flags=re.S,
        )
    else:
        anchor = "<h2>Questions</h2>"
        if anchor in html_text:
            html_text = html_text.replace(anchor, block + "\n" + anchor, 1)
        else:
            html_text = html_text.replace("</main>", block + "\n</main>", 1)

    # Add markets link in the Other lists ul if absent.
    if '/research-list/markets"' not in html_text:
        m = re.search(r'<h2>Other lists</h2><ul class="links">', html_text)
        if m:
            insert_at = m.end()
            html_text = (
                html_text[:insert_at]
                + '<li><a href="/research-list/markets">Market size by metro and trade (Census 2023)</a></li>'
                + html_text[insert_at:]
            )

    if html_text != orig:
        with open(path, "w", encoding="utf-8") as f:
            f.write(html_text)
        return True
    return False


# ---------------------------------------------------------------- C) hub + CSV

CSV_PATH = os.path.join(PUB, "research-list", "markets", "cbp-2023-local-service-counts.csv")
CSV_HEADER = [
    "slug", "area", "kind", "area_name", "naics", "census_label", "establishments",
    "lt5", "e5_9", "e10_19", "e20_49", "e50_plus", "paid_employees",
    "annual_payroll_usd_thousands", "source",
]


def write_csv() -> None:
    os.makedirs(os.path.dirname(CSV_PATH), exist_ok=True)
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(CSV_HEADER)
    for rec in PAGES:
        w.writerow([
            rec["slug"], rec["area"], rec["kind"], rec["area_name"], rec["naics"],
            TRADES[rec["slug"]]["census_label"], rec["est"], rec["lt5"], rec["e5_9"],
            rec["e10_19"], rec["e20_49"], rec["e50p"],
            "" if rec.get("emp") is None else rec["emp"],
            "" if rec.get("payroll_k") is None else rec["payroll_k"],
            D["source"],
        ])
    with open(CSV_PATH, "w", encoding="utf-8") as f:
        f.write(buf.getvalue())


def build_hub() -> str:
    title = "Local-service market size by metro: Census 2023 counts | Sipiteno"
    desc = (
        "How many local-service businesses are in each US metro and county? Census County Business "
        "Patterns 2023 counts for HVAC, plumbing, roofing, electrical, painting, landscaping, cleaning "
        "and pest control. 100 checked rows for $50."
    )
    url = "https://sipiteno.com/research-list/markets"

    dist = json.dumps({
        "@type": "DataDownload",
        "encodingFormat": "text/csv",
        "contentUrl": "https://sipiteno.com/research-list/markets/cbp-2023-local-service-counts.csv",
    }, ensure_ascii=False)
    dataset = (
        '<script type="application/ld+json">'
        + json.dumps({
            "@context": "https://schema.org",
            "@type": "Dataset",
            "name": "Local-service market size by US metro and county: Census County Business Patterns 2023 counts",
            "description": (
                "Establishment, employment and payroll counts from the US Census Bureau County Business "
                "Patterns 2023 for eight local-service trades across seven US metros and three counties, "
                "published by Sipiteno Ltd."
            ),
            "creator": {"@type": "Organization", "name": "Sipiteno Ltd"},
            "isBasedOn": "https://www2.census.gov/programs-surveys/cbp/datasets/2023/",
            "temporalCoverage": "2023",
            "distribution": [json.loads(dist)],
        }, ensure_ascii=False)
        + "</script>"
    )

    body = [
        "<!doctype html>",
        '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
        f"<title>{esc(title)}</title>",
        f'<meta name="description" content="{esc(desc)}">',
        f'<link rel="canonical" href="{url}">',
        '<meta name="robots" content="index,follow">',
        f'<meta property="og:title" content="{esc(title.split(" | Sipiteno")[0])}">'
        f'<meta property="og:description" content="{esc(desc)}">'
        f'<meta property="og:url" content="{url}">'
        '<meta property="og:type" content="website">'
        '<meta property="og:image" content="https://sipiteno.com/og-card-v2.png">',
        '<link rel="icon" href="/favicon.png">',
        HEAD_STYLE,
        STYLE_TABLES,
        dataset,
        breadcrumbs([
            ("Home", "/"),
            ("Research list", "/research-list"),
            ("Market size by metro", "/research-list/markets"),
        ]),
        '<script data-sipiteno-fleet="posthog"></script>',
        f'</head><body>\n{NAV}',
        '<div class="crumbs"><a href="/">Home</a> › <a href="/research-list">Research list</a> › '
        "Market size by metro</div>",
        "<main>",
        "<h1>How many local-service businesses are there? Counts by metro and trade (Census 2023)</h1>",
        "<p>The US Census Bureau's County Business Patterns counts employer establishments by industry and "
        "area. CBP counts establishments with paid employees; owner-only businesses with no payroll "
        "(nonemployer firms) are not included. Census adds noise to protect confidentiality, so small counts are approximate. All "
        "numbers on this page come from the 2023 CBP files (released 2025), NAICS codes as shown per "
        "table.</p>",
    ]

    for slug in SLUGS:
        t = TRADES[slug]
        hub_label = "HVAC and plumbing (NAICS 238220)" if slug == "hvac" else f"{label(slug)} (NAICS {t['naics']})"
        recs = [r for r in PAGES if r["slug"] == slug]
        recs.sort(key=lambda r: (0 if r["kind"] == "msa" else 1, -r["est"], r["area"]))
        rows = []
        for r in recs:
            name = metro(r["area_name"]) if r["kind"] == "msa" else r["area_name"]
            if exists(slug, r["area"]):
                area_cell = f'<a href="/research-list/{esc(slug)}/{esc(r["area"])}">{esc(name)}</a>'
            else:
                area_cell = esc(name)
            emp = fmt(r["emp"]) if r.get("emp") is not None else "n/a"
            rows.append(
                f"<tr><td>{area_cell}</td><td>{fmt(r['est'])}</td><td>{pct_int(r['lt5'], r['est'])}%</td><td>{emp}</td></tr>"
            )
        area_patterns_or_none = (
            '<p>NAICS 238220 covers plumbing, heating and air-conditioning contractors together; '
            "Census does not publish HVAC and plumbing separately.</p>"
        ) if slug == "hvac" else ""
        body.append(f"<h2>{esc(hub_label)}</h2>")
        if area_patterns_or_none:
            body.append(area_patterns_or_none)
        body.append(table(
            "<tr><th>Area</th><th>Establishments</th><th>Fewer than 5 employees</th><th>Paid employees</th></tr>"
            + "".join(rows)
        ))

    body.append(
        '<p class="small">Source: US Census Bureau, County Business Patterns 2023 (released 2025), metro '
        "definitions from OMB (July 2023). CBP counts establishments with paid employees; owner-only "
        "businesses with no payroll (nonemployer firms) are not included. Census adds noise to protect confidentiality, so "
        'small counts are approximate. Data files: <a href="https://www2.census.gov/programs-surveys/cbp/datasets/2023/">'
        "https://www2.census.gov/programs-surveys/cbp/datasets/2023/</a>. "
        'Download: <a href="/research-list/markets/cbp-2023-local-service-counts.csv">CSV of every count on this page</a>.</p>'
    )
    body.append(CTA)

    seen = set()
    links = []

    def add(href: str, text: str):
        if href not in seen:
            seen.add(href)
            links.append(f'<li><a href="{esc(href)}">{esc(text)}</a></li>')

    add("/research-list", "Research list ($50 per 100 rows)")
    for s in ALL_SLUGS:
        add(f"/research-list/{s}", f"{label(s)} research list")
    add("/research-list/niches", "All niches and buyers")
    body.append('<h2>Other lists</h2><ul class="links">' + "".join(links) + "</ul>")
    body.append("</main>")
    body.append(FOOTER)
    body.append("</body></html>")
    return "\n".join(body) + "\n"


# ------------------------------------------------------------- D) trade hubs

METROS_START = "<!-- cbp-metros:start -->"
METROS_END = "<!-- cbp-metros:end -->"


def metros_block(slug: str) -> str:
    recs = [r for r in PAGES if r["slug"] == slug and r["kind"] == "msa"]
    recs.sort(key=lambda r: (-r["est"], r["area"]))
    items = []
    seen_area = set()
    if slug != "plumbing":
        targets = [(slug, r) for r in recs]
        for link_slug, r in targets:
            if r["area"] in seen_area:
                continue
            seen_area.add(r["area"])
            m = metro(r["area_name"])
            if exists(link_slug, r["area"]):
                items.append(
                    f'<li><a href="/research-list/{esc(link_slug)}/{esc(r["area"])}">{esc(m)}</a>: {fmt(r["est"])} businesses</li>'
                )
    else:
        # plumbing hub: link the hvac new pages, labelled 'HVAC and plumbing'
        for r in [r for r in PAGES if r["slug"] == "hvac" and r["kind"] == "msa"]:
            m = metro(r["area_name"])
            if exists("hvac", r["area"]):
                items.append(
                    f'<li><a href="/research-list/hvac/{esc(r["area"])}">HVAC and plumbing: {esc(m)}</a>: {fmt(r["est"])} businesses</li>'
                )
        # plus its own existing plumbing/* pages
        for r in [r for r in PAGES if r["slug"] == "plumbing" and exists("plumbing", r["area"])]:
            m = metro(r["area_name"]) if r["kind"] == "msa" else r["area_name"]
            items.append(
                f'<li><a href="/research-list/plumbing/{esc(r["area"])}">Plumbing: {esc(m)}</a>: {fmt(r["est"])} businesses</li>'
            )
        if exists("plumbing", "central-nj"):
            items.append('<li><a href="/research-list/plumbing/central-nj">Plumbing: central NJ</a></li>')
    items.append('<li><a href="/research-list/markets">Market size for all metros and trades (Census 2023)</a></li>')
    return (
        METROS_START
        + "\n<h2>Market size by metro (Census 2023)</h2>\n"
        + '<ul class="links">\n'
        + "\n".join(items)
        + "\n</ul>\n"
        + METROS_END
    )


def enrich_trade_hub(slug: str) -> bool:
    path = os.path.join(PUB, "research-list", slug, "index.html")
    if not os.path.exists(path):
        return False
    with open(path, encoding="utf-8") as f:
        text = f.read()
    orig = text
    block = metros_block(slug)
    if METROS_START in text and METROS_END in text:
        text = re.sub(
            re.escape(METROS_START) + r".*?" + re.escape(METROS_END),
            lambda _m: block,
            text,
            flags=re.S,
        )
    else:
        anchor = "<h2>Questions</h2>"
        if anchor in text:
            text = text.replace(anchor, block + "\n" + anchor, 1)
        else:
            text = text.replace("</main>", block + "\n</main>", 1)
    if text != orig:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return True
    return False


NICHES_START = "<!-- cbp-markets-link:start -->"
NICHES_END = "<!-- cbp-markets-link:end -->"


def enrich_niches() -> bool:
    path = os.path.join(PUB, "research-list", "niches", "index.html")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    orig = text
    block = (
        NICHES_START
        + '\n<p><a href="/research-list/markets">Market size by metro and trade, from Census 2023 counts</a></p>\n'
        + NICHES_END
    )
    if NICHES_START in text:
        text = re.sub(re.escape(NICHES_START) + r".*?" + re.escape(NICHES_END), lambda _m: block, text, flags=re.S)
    else:
        text = text.replace("</main>", block + "\n</main>", 1)
    if text != orig:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return True
    return False


# ---------------------------------------------------------------- E) sitemap

def update_sitemap() -> int:
    path = os.path.join(PUB, "sitemap.xml")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    head, rest = text.split("<urlset", 1)
    entries = re.findall(r"<url>.*?</url>", rest, re.S)
    locs = {re.search(r"<loc>([^<]+)</loc>", e).group(1): e for e in entries}

    new_urls = [f"https://sipiteno.com/research-list/{s}/{a}" for s, a in
                sorted({(r["slug"], r["area"]) for r in PAGES
                        if r["kind"] == "msa" and r["area"] != "columbus-oh" and r["slug"] != "plumbing"})]
    new_urls.append("https://sipiteno.com/research-list/markets")
    # Review fix (Sipi): only append missing URLs; never rewrite or reorder existing
    # entries (the old rewrite stripped indentation from every <url>).
    missing = [u for u in new_urls if u not in locs]
    if not missing:
        return 0
    block = "".join(
        f"  <url>\n    <loc>{u}</loc>\n    <lastmod>{LASTMOD}</lastmod>\n"
        "    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>\n"
        for u in missing)
    i = text.rindex("</urlset>")
    with open(path, "w", encoding="utf-8") as f:
        f.write(text[:i] + block + text[i:])
    return len(missing)


# ------------------------------------------------------------------------ main

def main():
    created = modified = 0

    new_recs = [r for r in PAGES if r["kind"] == "msa" and r["area"] != "columbus-oh" and r["slug"] != "plumbing"]
    new_recs.sort(key=lambda r: (r["slug"], r["area"]))
    assert len(new_recs) == 49, f"expected 49 new pages, got {len(new_recs)}"
    for rec in new_recs:
        path = page_path(rec["slug"], rec["area"])
        os.makedirs(os.path.dirname(path), exist_ok=True)
        content = build_new_page(rec)
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                if f.read() == content:
                    continue
        with open(path, "w", encoding="utf-8") as f:
            f.write(content)
        created += 1

    enriched_pages = []
    for rec in PAGES:
        if exists(rec["slug"], rec["area"]) and not any(
            r["slug"] == rec["slug"] and r["area"] == rec["area"] and r["kind"] == "msa"
            and r["area"] != "columbus-oh" for r in new_recs
        ):
            if enrich_existing(rec):
                modified += 1
                enriched_pages.append(f"{rec['slug']}/{rec['area']}")

    write_csv()

    hub_path = os.path.join(PUB, "research-list", "markets", "index.html")
    hub_content = build_hub()
    if os.path.exists(hub_path):
        with open(hub_path, encoding="utf-8") as f:
            if f.read() != hub_content:
                with open(hub_path, "w", encoding="utf-8") as f:
                    f.write(hub_content)
                modified += 1
    else:
        with open(hub_path, "w", encoding="utf-8") as f:
            f.write(hub_content)
        created += 1

    for s in ALL_SLUGS:
        if enrich_trade_hub(s):
            modified += 1
    if enrich_niches():
        modified += 1
    sitemap_added = update_sitemap()

    print(f"pages created: {created}")
    print(f"files modified: {modified}")
    print(f"enriched: {enriched_pages}")
    print(f"sitemap urls added: {sitemap_added}")
    print(f"csv rows: {len(PAGES)} at {os.path.relpath(CSV_PATH, ROOT)}")


if __name__ == "__main__":
    main()
