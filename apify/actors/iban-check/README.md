# Sipiteno IBAN + BIC Check

Validate an IBAN before an agent pays or saves bank details: country length (89 IBAN countries), mod-97 check digits, bank code, SEPA scope. Optional BIC: ISO 9362 format, test BIC, and whether its country and bank code fit the IBAN (catches swapped details in GB, IE, NL). Offline, instant, nothing stored. It proves the number is well-formed, not that the account exists or who owns it. $0.005 USDC on Base. Card plan: sipi_ key.

This Actor calls `https://sipiteno.com/api/x402/iban-check` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.02 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "iban": "GB29NWBK60161331926819",
  "bic": "NWBKGB2L",
  "now": "2026-12-14T12:00:00.000Z"
}
```

Batch example:

```json
{ "items": [{
  "iban": "GB29NWBK60161331926819",
  "bic": "NWBKGB2L",
  "now": "2026-12-14T12:00:00.000Z"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.02 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/iban-check`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
