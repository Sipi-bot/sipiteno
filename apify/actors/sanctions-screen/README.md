# Sipiteno Sanctions Name Screen (OFAC)

Screen a person, company, vessel or aircraft name against the U.S. Treasury OFAC SDN and Consolidated (non-SDN) lists before onboarding, paying or shipping. Fuzzy matching over names and aliases, with optional type, country and birth-year filters. Lists pulled live from OFAC, cached 6 h; names are not stored. Returns potential_match or no_match plus scored hits. EU/UN/UK lists not included. $0.005 USDC on Base. Card plan: sipi_ key.

This Actor calls `https://sipiteno.com/api/x402/sanctions-screen` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.02 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "name": "Viktor Bout",
  "type": "individual"
}
```

Batch example:

```json
{ "items": [{
  "name": "Viktor Bout",
  "type": "individual"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.02 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/sanctions-screen`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
