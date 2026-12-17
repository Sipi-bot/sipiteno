#!/usr/bin/env python3
"""Repair tool descriptions after the stray B5 background job:
- tracked modules: restored by `git checkout --` (run before this script)
- the 3 untracked new modules: rewrite description with the authored literal"""
import pathlib, re

RESTORES = {
    "x402-settlement-survival.mjs": (
        'Use when you need to know whether your catalog listing survives the 30-day no-settlement cull - '
        'the Coinbase catalog removes endpoints that go a month without a settlement, deletes ~720 listings a day, '
        'and the Bazaar median listing has exactly 1 paying wallet. Send days_since_last_settlement=, '
        'distinct_payers_30d=, listing_age_days=, price_usd= and get the runway, the risk verdict and the one action '
        'that keeps you listed. $0.002 on Base.'
    ),
    "x402-shibarium-rail-fit.mjs": (
        'Use when you need to decide whether to add the Shibarium x402 rail - it went live 2026-12-16 with six tokens '
        'and same-contract-addresses compatibility, but settled zero SHIB payments and no confirmed agent payer in its '
        'first morning, so the rail works and demand is unproven. Send base_settlements_30d=, price_usd=, shib_audience=, '
        'multi_rail_already= and get add, wait or skip with the ops cost spelled out. $0.002 on Base.'
    ),
    "x402-catalog-shortlist.mjs": (
        'Use when you need to know which x402 catalogs will actually accept your listing - a measured audit of 22 '
        'facilitator domains found only 4 accept self-registration (PayAI, UltravioletaDAO, Dexter, Questflow), the '
        'Coinbase catalog is settle-driven and read-only ones waste submissions. Send catalog_listings=, settled_ever=, '
        'use_when_present=, description_len=, price_usd=, has_mcp= and get a ranked no-spend submission plan. $0.003 on Base.'
    ),
}

base = pathlib.Path("api/_lib/x402tools")
for fn, desc in RESTORES.items():
    p = base / fn
    t = p.read_text()
    # collapse the nested "Use when you need use when..." garbage: replace the
    # first description:"..." occurrence with the authored literal
    new_t, k = re.subn(r'description: "(?:[^"\\]|\\.)*",', 'description: "' + desc + '",', t, count=1)
    if k != 1:
        print("PATCH FAILED:", fn)
        continue
    p.write_text(new_t)
    print("restored:", fn)
