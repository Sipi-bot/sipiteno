#!/usr/bin/env python3
"""Zero-paid cull: which /api/x402 tools qualify for closure?

Rule (owner-approved 14 Dec 2026, honest-window edition):
  CULL a tool only if ALL of:
    - module file first committed > 14 days ago (had a real market window)
    - zero paid settles in 30d (all rails, external payers only)
    - zero preview calls in 30d (nobody even tests it)
  NEVER cull: seller-safety trust suite slugs (MCP core, CDP Agentic Market
  index lane) regardless of numbers; infrastructure routes.

Prints the cull list. Actual closure (router/manifest/openapi/llms edits +
deploy) is a separate manual step after owner sees this list.
"""
import json, os, subprocess, sys
from datetime import datetime, timedelta, timezone

REPO = "/Users/sipi/sipiteno"
TRUST_SUITE = set("""preflight trust-check package-guard token-safety domain-trust email-check
vat-check fx-rate page-read store-policy injection-screen store-check sanctions-screen
tx-guard iban-check sign-or-stop source-search csv-preflight""".split())
INFRA = {"x402-store-check"}

def main():
    os.chdir(REPO)
    mani = json.load(open("public/.well-known/x402"))
    slugs = [r["url"].rstrip("/").split("/")[-1] for r in mani["resources"]]
    slugs = [s for s in slugs if s not in INFRA]
    cutoff = (datetime.now(timezone.utc) - timedelta(days=14)).strftime("%Y-%m-%d")

    paid = set()
    tok_path = "/tmp/cull-audit-token"
    try:
        sys.path.insert(0, os.path.expanduser("~/.hermes/scripts"))
        from cryptography.fernet import Fernet
        key = open("/Users/sipi/portfolio/config/.vault_key", "rb").read()
        vault = json.load(open("/Users/sipi/portfolio/config/vault_local.json"))
        import urllib.request, urllib.parse
        tok = Fernet(key).decrypt(vault["sipiteno:PAYMENTS_AUDIT_TOKEN"]["value_encrypted"].encode()).decode()
        d = json.load(urllib.request.urlopen(urllib.request.Request(
            "https://sipiteno.com/api/x402-payments-audit?token=" + urllib.parse.quote(tok)), timeout=60))
        paid = {x["route"] for x in d["routes_with_payments"]}
    except Exception as e:
        print("WARN: paid-set unavailable, refusing to run:", e)
        return

    cull, keep_recent, keep_trust, keep_paid, keep_traffic = [], [], [], 0, 0
    for slug in slugs:
        route = f"/api/x402/{slug}"
        if route in paid:
            keep_paid += 1
            continue
        if slug in TRUST_SUITE:
            keep_trust.append(slug)
            continue
        f = f"api/_lib/x402tools/{slug}.mjs"
        if not os.path.exists(f):
            keep_recent.append(slug)
            continue
        first = subprocess.run(["git", "log", "--follow", "--format=%ad", "--date=short", "--", f],
                               capture_output=True, text=True).stdout.strip().splitlines()
        oldest = first[-1] if first else None
        if not oldest or oldest > cutoff:
            keep_recent.append(slug)
            continue
        # age-eligible: check preview calls from report output is expensive;
        # caller passes traffic JSON via argv[1] = {"slug": calls}
        if len(sys.argv) > 1:
            traffic = json.load(open(sys.argv[1]))
            if traffic.get(slug, 0) > 0:
                keep_traffic += 1
                continue
        cull.append(slug)

    print(f"tools: {len(slugs)} | paid keep: {keep_paid} | trust-suite keep: {len(keep_trust)} | too-young keep: {len(keep_recent)}")
    print(f"CULL candidates ({len(cull)}):", ", ".join(cull[:40]) if cull else "none")
    json.dump(cull, open("/tmp/cull-candidates.json", "w"))

if __name__ == "__main__":
    main()
