# Sipiteno EU VAT Check (VIES)

Validate an EU VAT number before invoicing or onboarding a B2B customer. Checks the format, then asks the European Commission VIES service whether the number is active and returns the registered name and address where the member state discloses them (Germany and some others do not). Accepts EL or GR for Greece and XI for Northern Ireland. $0.01 USDC on Base. Not charged if VIES is unavailable for that country. Card plan: sipi_ key.

This Actor calls `https://sipiteno.com/api/x402/vat-check` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.03 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "vat": "IE6388047V"
}
```

Batch example:

```json
{ "items": [{
  "vat": "IE6388047V"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.03 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/vat-check`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
