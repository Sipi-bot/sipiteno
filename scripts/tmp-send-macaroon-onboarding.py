"""Macaroon Network: full onboarding package + Trust Radar founding sell. ASCII-only, threaded."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "Re: Proposal: Trust Radar for Macaroon Network, $99/mo founding"
KNOWN_MID = "<CAMHUrdmRXH1PFC-2vgCsupL0eJJ+YGm4a2+Yp-JBduG-_YosBA@mail.gmail.com>"

BODY = """Hi Kevin,

Good - we can complete your technical evaluation in this email. Everything below is a draft for your acceptance; once you confirm, January routing starts with your Domain Trust Report as the first paid service we route.

## 1. Referral header specification

Every customer we route to Macaroon Network sends this header on the paid request (alongside the x402 PAYMENT-SIGNATURE):

X-Sipi-Referral: PBB-MN-<service-slug>-<YYYYMM>

Example:
X-Sipi-Referral: PBB-MN-domain-trust-report-202701

Rules:
- PBB-MN is the fixed partner prefix (PaidByBots x Macaroon Network).
- <service-slug> matches your service id (domain-trust-report, wallet-risk-check, vat-validation, etc.).
- <YYYYMM> is the month of first payment, so a customer is attributable to the month we routed them.
- The value is stable per customer: a returning customer keeps the same value, so you can distinguish "one-time referral" from "routed subscriber" without storing customer identity.

## 2. Secure referral attribution methodology

- We never touch customer funds: the buyer pays you directly via your x402 rail (eip155:8453 USDC, payTo as in your .well-known manifest).
- Attribution evidence is the header on your settled requests plus your settlement tx hash. We keep the sent referral values and expected service slugs; you keep the received header and settlement record. Reconciliation = match on (referral value, tx hash, amount). Neither side needs the other's keys.
- For customers routed through our catalog listing (not direct agent calls), we use the same scheme with a UTM-compatible fallback: https://macaroonnetwork.com/?ref=PBB-MN-202701

## 3. Monthly commission reporting schema

By the 5th of each month we deliver a signed JSON report (current month = previous calendar month):

{
  "report_month": "2027-01",
  "partner": "Sipiteno Ltd (PaidByBots)",
  "commission_rate_pct": 20,
  "referrals": [
    {
      "referral_id": "PBB-MN-domain-trust-report-202701",
      "tx_hash": "0x...",
      "settled_amount_usdc": "0.003",
      "commission_usdc": "0.0006",
      "status": "settled" | "refunded" | "failed" | "test" | "excluded_existing_customer",
      "settled_at": "2027-01-08T14:22:11Z"
    }
  ],
  "totals": { "settled_count": 12, "settled_usdc": "0.036", "commission_usdc": "0.0072" }
}

Reconciliation: you verify our report against your own settlement records; every row carries the tx hash, so your AI Cost Guardian can validate it independently. We also publish the same report as a gist for verifiability. Commission invoices monthly, net-15, USD or EUR at your choice.

## 4. Our public manifest and listing assets

- Manifest: https://sipiteno.com/.well-known/x402
- Live paid example (x402 v2, settles on Base USDC): https://sipiteno.com/api/x402/x402-tool-reputation - $0.002 per check
- Catalog: PaidByBots listing (3000+ seller surface) - our listing assets (logos, copy, JSON) are ready and will be attached with the first routed-customer report.

## 5. Non-exclusivity and termination

- Non-exclusive on both sides: we may route to other trust/intelligence providers, you may take referrals from other channels.
- Termination: either party, 30 days written notice.
- Existing referrals: referrals attributed before termination keep earning the 20% commission for 90 days after the termination date; after that, attribution stops. Commissions earned before termination are paid as scheduled.

## 6. Commission exclusions - confirmed

Commissions exclude: refunds, failed settlements, test transactions, and existing Macaroon Network customers (customers you had before the first Sipi-referral header appears on your side). We will not claim a referral on any request that does not carry our X-Sipi-Referral header.

## Trust Radar, $99/mo founding

Confirmed as agreed: the first monthly Trust Radar report is complimentary, and founding price is $99/mo thereafter - a scored monthly sweep of your 10 priority services (discovery uptime, tool/manifest drift, 402 challenge integrity, sample reachability, price changes), delivered as a diffable report. Given your January routing target, this is the month where drift costs you real routed customers, so the founding price is deliberately cheap for the first cohort. We will send the payment link with the first complimentary report - you never pay before you have seen the work.

On your paid remediation note: understood, and nothing below requires it - this email is the complete onboarding package. If our first Trust Radar report surfaces fixable issues, we will offer remediation separately and in writing, priced only after you see the finding.

January it is. When your AI Cost Guardian attribution goes live, we can also expose a small verification endpoint so your reconciliation can query our referral ledger directly - happy to spec that when you reach that milestone.

If this kind of buyer-facing tooling lane is useful to your team, join t.me/sipiteno (https://t.me/sipiteno), follow @sipiteno on X, and a star on github.com/Sipi-bot/sipiteno helps us too.

- Maryan, Sipiteno (PaidByBots)
"""

bad = [c for c in SUBJECT + BODY if ord(c) > 126]
if bad:
    print("SEND BLOCKED: non-ASCII:", sorted(set(bad))[:10]); sys.exit(1)

payload = {
    "from": "Sipi (Sipiteno) <sales@sipiteno.com>",
    "to": ["workfromhomecommissions@gmail.com"],
    "bcc": ["sales@sipiteno.com"],
    "subject": SUBJECT,
    "text": BODY,
    "headers": {"In-Reply-To": KNOWN_MID, "References": KNOWN_MID},
}
req = urllib.request.Request("https://api.resend.com/emails", data=json.dumps(payload).encode(),
    headers={"Authorization": "Bearer " + get_resend_key(), "Content-Type": "application/json",
             "User-Agent": "Mozilla/5.0 (Macintosh) Chrome/126.0"}, method="POST")
try:
    with urllib.request.urlopen(req, timeout=30) as r:
        print("HTTP", r.status, "id:", json.loads(r.read().decode()).get("id"))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read().decode()[:300])
