#!/usr/bin/env python3
"""Rewrite 6 tool descriptions with the slug woven in, keeping
Use-when-first, <=450 chars and the price ending."""
import pathlib, re

NEW = {
    "x402-payer-quality-classifier": 'Use when you need to know if your x402 settlements are real buyers or bots - a 2026-12-17 Base study classified 57.3% of payments script-like, 35.1% operator self-dealing, only 7.5% agent-like, yet humans carried 10.8% of value. Send repeat_amount_share_pct=, payments_per_payer_30d=, distinct_payers_30d=, price_usd=, same_funder_suspected= to x402-payer-quality-classifier. $0.002 on Base.',
    "x402-xdc-rail-fit": 'Use when you need to decide whether to add the XDC Network x402 rail - the trade-finance chain announced support on 2026-12-16 with no volumes, no partners, no timeline and an open KYA question, and no client integration path exists yet. Send base_settlements_30d=, price_usd=, xdc_audience=, multi_rail_already= to x402-xdc-rail-fit for watchlist, wait or skip. $0.002 on Base.',
    "x402-personal-agent-opt": 'Use when you need to know if your site is ready for Personal Agent Optimization - Adobe data shows LLM-channel traffic up 91% YoY converting 72% higher while 1 in 10 pages agents visit errors out. Send agent_error_rate_pct=, llm_traffic_share_pct=, authorized_actions_declared=, display_only_policy=, conversion_tracked= to x402-personal-agent-opt for your PAO verdict. $0.003 on Base.',
    "x402-settlement-survival": 'Use when you need to know whether your catalog listing survives the 30-day no-settlement cull - the Coinbase catalog removes endpoints that go a month without a settlement, deletes ~720 listings a day, and the Bazaar median listing has 1 paying wallet. Send days_since_last_settlement=, distinct_payers_30d=, listing_age_days=, price_usd= to x402-settlement-survival for runway, risk verdict and the action that keeps you listed. $0.002 on Base.',
    "x402-shibarium-rail-fit": 'Use when you need to decide whether to add the Shibarium x402 rail - it went live 2026-12-16 with six tokens and same-contract-addresses compatibility, but settled zero SHIB payments and no confirmed agent payer in its first morning. Send base_settlements_30d=, price_usd=, shib_audience=, multi_rail_already= to x402-shibarium-rail-fit for add, wait or skip with the ops cost spelled out. $0.002 on Base.',
    "x402-catalog-shortlist": 'Use when you need to know which x402 catalogs actually accept listings - a 2026-12-15 audit of 22 catalogs found only 4 accept self-registration, the Coinbase catalog is settle-driven, and read-only feeds waste submissions. Send catalog_listings=, settled_ever=, use_when_present=, description_len=, price_usd=, has_mcp= to x402-catalog-shortlist for a ranked no-spend plan. $0.003 on Base.',
}

for slug, desc in NEW.items():
    p = pathlib.Path(f"api/_lib/x402tools/{slug}.mjs")
    t = p.read_text()
    assert len(desc) <= 450, f"{slug}: {len(desc)} > 450"
    t2, k = re.subn(r'description: "(?:[^"\\]|\\.)*",', 'description: "' + desc + '",', t, count=1)
    assert k == 1, slug
    p.write_text(t2)
    print("ok", slug, len(desc))

# refresh wk manifests' descriptions for the 6 slugs
import json
for fname in ["public/.well-known/x402", "public/.well-known/x402.json"]:
    p = pathlib.Path(fname)
    doc = json.loads(p.read_text())
    n = 0
    for r in doc["resources"]:
        slug = r["url"].rsplit("/", 1)[-1]
        if slug in NEW:
            r["description"] = NEW[slug]
            n += 1
    p.write_text(json.dumps(doc, indent=1) + "\n")
    print(fname, "updated", n)
