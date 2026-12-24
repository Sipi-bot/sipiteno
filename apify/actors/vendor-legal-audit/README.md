# Sipiteno Vendor Legal & ToS Risk Audit

vendor-legal-audit: audit any vendor's public Terms, Privacy Policy and DPA before an AI agent signs up or sends company data. Checks 10 B2B legal risk clauses (AI training, auto-renewal lock-in, unilateral changes, arbitration, liability cap, deletion, subprocessors, governing law, GDPR/SOC2/DPA, indemnity) with quoted evidence, 0-100 risk_score, allow/review/hold verdict, SHA-256 policy_fingerprint. $0.03 USDC on Base/BSC or MPP. Card plan: sipi_ key.

This Actor calls `https://sipiteno.com/api/x402/vendor-legal-audit` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.05 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "domain": "stripe.com"
}
```

Batch example:

```json
{ "items": [{
  "domain": "stripe.com"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.05 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/vendor-legal-audit`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
