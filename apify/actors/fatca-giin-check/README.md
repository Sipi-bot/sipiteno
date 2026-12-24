# Sipiteno FATCA GIIN Check

fatca-giin-check: validate a counterparty FATCA GIIN and look it up on the IRS monthly FFI list. Returns FFI legal name, country, category, and list snapshot date. Built for bank, fund admin, and cross-border payment onboarding agents. $0.03 USDC per call on Base/BSC or MPP. Not charged when the GIIN format is invalid or the registry snapshot is unavailable.

This Actor calls `https://sipiteno.com/api/x402/fatca-giin-check` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.05 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "giin": "09XCEX.00000.LE.826"
}
```

Batch example:

```json
{ "items": [{
  "giin": "09XCEX.00000.LE.826"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.05 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/fatca-giin-check`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
