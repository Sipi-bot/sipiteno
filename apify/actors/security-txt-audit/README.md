# Sipiteno security.txt RFC 9116 Audit

security-txt-audit: check whether a domain publishes a valid security.txt (RFC 9116) before an agent reports a vulnerability or scores vendor security hygiene. Probes /.well-known/security.txt then /security.txt and returns present, location, Contact entries, Expires with days left, expired flag, Policy, Encryption, Canonical match, PGP signature, content type, issues and a 0-100 score. $0.02 USDC per call on Base/BSC or MPP. Not charged when the domain does not answer.

This Actor calls `https://sipiteno.com/api/x402/security-txt-audit` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.04 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "domain": "google.com"
}
```

Batch example:

```json
{ "items": [{
  "domain": "google.com"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.04 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/security-txt-audit`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
