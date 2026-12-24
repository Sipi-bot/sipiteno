# Sipiteno Domain Trust Check

Check a domain before an agent emails it, pays it or trusts its content. Returns registration age, registrar, expiry and status (RDAP), nameservers, address and MX records, SPF and DMARC policy, CAA and DNSSEC validation, then an allow, review or block verdict with the reasons (new registration, on hold, expired, no mail auth). $0.01 USDC on Base. Not charged if DNS cannot be reached.

This Actor calls `https://sipiteno.com/api/x402/domain-trust` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.03 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "domain": "example.com"
}
```

Batch example:

```json
{ "items": [{
  "domain": "example.com"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.03 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/domain-trust`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
