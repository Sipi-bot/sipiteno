# Sipiteno Package Guard

Call before a coding agent installs an npm or PyPI package. Says whether the package exists (catches hallucinated names), its age, weekly downloads, deprecation, install scripts, OSV advisories including MAL- malware reports, and the nearest popular name it may be imitating. Returns install, review or block with reasons. $0.005 USDC on Base. Not charged if the registry cannot be reached. Card plan: sipi_ key.

This Actor calls `https://sipiteno.com/api/x402/package-guard` with a Sipiteno partner key. Buyers pay through Apify pay-per-event. Suggested price: **$0.02 per result**.

## What you get

A dataset row per input item with the live JSON from the Sipiteno handler. Failed items are stored as structured errors and are not charged.

## Input

Single call: fill the fields below. Batch: put an array of those objects in `items`.

Example:

```json
{
  "ecosystem": "npm",
  "name": "unused-imports"
}
```

Batch example:

```json
{ "items": [{
  "ecosystem": "npm",
  "name": "unused-imports"
}] }
```

## Pricing suggestion

Pay-per-event: `result` at $0.02 per successful dataset item. Adjust in Apify Console after the first Store review. This is a marketplace suggestion, not a Sipiteno invoice.

## Honesty

The Actor returns the same pre-check signals as the public API. It is not a legal determination, not a guarantee, and not a substitute for the official registry operator. Upstream outages are returned as errors.

## Setup

1. Create the Actor from GitHub folder `#main:apify/actors/package-guard`.
2. Set secret env `SIPITENO_PARTNER_KEY`.
3. Enable pay-per-event and set the `result` price.
