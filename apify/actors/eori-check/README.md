# Sipiteno EU EORI Check (EOS)

Validate up to 10 EU EORI numbers against the official European Commission EOS SOAP service. Returns valid/invalid per number, country prefix, scope (EU, GB with a note to use HMRC, or non-EU), and trader name/address when EOS discloses them. $0.01 USDC. Not charged if EOS is unavailable or returns a fault.

This Actor calls `https://sipiteno.com/api/x402/eori-check` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.03 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "eori": "DE123456789012345"
}
```

Batch example:

```json
{ "items": [{
  "eori": "DE123456789012345"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.03 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/eori-check`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
