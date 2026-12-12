#!/usr/bin/env python3
"""Moat audit of the sipiteno x402 catalog per the Dec 2026 owner frame:
agents in assistants call CONNECTED tools; quantity doesn't help; an API has value
only if it gives what the model cannot get itself (exclusive data, real-world action,
guaranteed freshness, regional niche), bought repeatedly. Scores every tool in
public/.well-known/x402 and writes reports/api-moat-audit-2026-12.md."""
import json, re, os
from collections import Counter

ROOT = os.path.expanduser("~/sipiteno")
d = json.load(open(f"{ROOT}/public/.well-known/x402"))
res = d["resources"]
now_tag = "2026-12-13"

def classify(url, desc):
    slug = url.rsplit("/", 1)[-1].replace("x402-", "")
    t = (slug + " " + desc).lower()
    # regional niche (ignored by big players)
    regional = any(k in t for k in ("uk-officers", "vat-check", "iban", "grants", "greek", "ukrain", "hellenc", "eu-vat", "eidas"))
    # real-world action / verification against an authority
    action = any(k in t for k in ("preflight", "check-endpoint", "sign-or-stop", "delivery-proof", "dispute-pack", "seller-check", "erc8004", "passport", "dispute"))
    # exclusive composite data (aggregation + verdict, not single-source repack)
    composite = any(k in t for k in ("seller-safety", "payto-stability", "price-drift", "delist-risk", "trust-ladder", "market-share", "niche-audit", "search-rank", "directory-coverage", "ontario", "protocol-coverage", "listing-quality", "description-quality", "registry-noise"))
    # pure math / deterministic calculator - a model does this itself in 12 months
    math = any(k in t for k in ("fit", "budget", "price-band", "breakeven", "amortiz", "loan", "vat-calc", "percent", "date-math", "cost", "pricing", "fee", "roi", "apy", "token", "latency", "split-net", "quote", "timeout", "pacing", "fleet", "refund", "escrow", "clearing", "upto", "settle", "batch"))
    # thin public-data wrapper
    wrapper = any(k in t for k in ("crypto-price", "gas-fees", "trending-coins", "base-tx", "balances", "peg", "defi-yields", "swap-quote", "bridge-quote", "word-frequency", "sentences", "url-parse", "byte-size", "text-extract", "rot-shift", "text-stats", "text-wrap", "list-format", "toml-json", "card-validate", "grammar-count", "geo-distance", "filename-clean", "jwt-decode", "mac-info", "duration-format", "html-escape", "md-table", "color-contrast", "company-enrich", "web-search"))
    if regional and (action or composite):
        cat, tier = "regional_niche", "A"
    elif regional:
        cat, tier = "regional_niche", "B"
    elif composite:
        cat, tier = "composite_verdict", "A" if "safety" in t or "trust" in t else "B"
    elif action:
        cat, tier = "verification_action", "A"
    elif math:
        cat, tier = "math_selfserve", "C"
    elif wrapper:
        cat, tier = "wrapper_risk", "D"
    else:
        cat, tier = "other", "C"
    return cat, tier, slug

rows = []
for r in res:
    cat, tier, slug = classify(r["url"], r.get("description", ""))
    rows.append({"slug": slug, "url": r["url"], "cat": cat, "tier": tier,
                 "desc": r.get("description", "")[:110], "price": ("$0.002" if "0.002" in r.get("description","") else "varies")})

counts = Counter(r["cat"] for r in rows)
tiers = Counter(r["tier"] for r in rows)

A = [r for r in rows if r["tier"] == "A"]
C = [r for r in rows if r["tier"] == "C"]
D = [r for r in rows if r["tier"] == "D"]

lines = []
lines.append(f"# API Moat Audit - {len(rows)} tools - {now_tag}\n")
lines.append("Frame: agents in ChatGPT/Claude/Gemini call CONNECTED tools (MCP/connectors); ")
lines.append("quantity doesn't help. Value = what the model cannot get itself: exclusive data, ")
lines.append("real-world action, guaranteed freshness, regional niche. Two questions per tool: ")
lines.append("repeat purchases? and can the model self-serve within 12 months?\n")
lines.append(f"## Category counts\n")
for c, n in counts.most_common():
    lines.append(f"- {c}: {n}")
lines.append(f"\nTier A (moat, keep+promote): {len(A)} | C (rework or fold): {len(C)} | D (wrapper risk, sunset candidates): {len(D)}\n")
lines.append("## Tier A - moat tools (promote to MCP lane + SEO)\n")
for r in A:
    lines.append(f"- {r['slug']} [{r['cat']}] {r['url']}")
lines.append("\n## Tier D - wrapper risk (next next assistants self-serve these; fold into bundles or sunset)\n")
for r in D[:40]:
    lines.append(f"- {r['slug']}")
if len(D) > 40:
    lines.append(f"- ... and {len(D)-40} more")
lines.append("\n## Verdict\n")
lines.append("The catalog's moat concentrates in composite buyer-trust verdicts (seller-safety family), ")
lines.append("verification actions (dispute-pack, delivery-proof, preflights) and the regional slice ")
lines.append("(UK/EU registers, VAT, IBAN). The long tail of calculators is model-self-serve within 12 months - ")
lines.append("its value is only as free funnels/SEO into the moat tools, not as standalone paid products. ")
lines.append("Recommended single-API 60-day repeat-buyer test: the composite trust verdict family ")
lines.append("(seller-safety + payto-stability + price-drift bundled as ONE 'can I pay this seller' endpoint), ")
lines.append("because it is repeat-purchase by design (every new seller an agent pays), draws on cross-source ")
lines.append("data a model cannot fetch in one shot, and already has third-party proof (the402.dev, jaypay, Ontario).")
open(f"{ROOT}/reports/api-moat-audit-2026-12.md", "w").write("\n".join(lines) + "\n")
print(json.dumps({"total": len(rows), "counts": dict(counts), "tiers": dict(tiers)}, indent=1))
