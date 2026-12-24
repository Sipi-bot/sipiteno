# Publish Sipiteno compliance Actors on Apify

Do not merge or deploy from this note. Create each Actor in Apify Console after the partner key exists.

## 1. Issue the partner key

On a machine that can reach the Sipiteno key store (same Postgres or KV as card billing):

```bash
node scripts/issue-partner-key.mjs
```

Copy `api_key` (starts with `sipi_`). It is shown once. Optional: add the printed `sha256` to Vercel env `PARTNER_KEYS` (comma-separated hashes). The Actor itself uses the plaintext key as `SIPITENO_PARTNER_KEY`.

If the store is not available, generate a random secret, put only its SHA-256 hex digest in `PARTNER_KEYS`, and use the plaintext as `SIPITENO_PARTNER_KEY`.

## 2. Create each Actor from this GitHub repo

In [Apify Console](https://console.apify.com/actors) → Create new → Git repository.

For each name below, set:

- Git URL: `https://github.com/Sipi-bot/sipiteno`
- Git branch / folder: `#main:apify/actors/<name>`
  After this PR merges, use `main`. Until then use the PR branch, for example `#cursor/marketplace-compliance-apis-d41b:apify/actors/<name>`.

Actors:

1. `sanctions-screen`
2. `vat-check`
3. `vendor-legal-audit`
4. `iban-check`
5. `injection-screen`
6. `package-guard`
7. `eori-check`
8. `fatca-giin-check`
9. `security-txt-audit`
10. `domain-trust`

Build with the included `Dockerfile` (`apify/actor-node:20`).

## 3. Set the Actor secret

Actor → Settings → Environment variables (secret):

- Name: `SIPITENO_PARTNER_KEY`
- Value: the partner `sipi_` key (or the plaintext whose hash is in `PARTNER_KEYS`)

Do not put the key in input JSON or in the Actor source.

## 4. Pay-per-event

Enable pay-per-event on the Actor. Suggested event name: `result`. Suggested prices are in each Actor README, from $0.01 to $0.05 per successful dataset item. Failed items are stored as errors and are not charged.

Buyers pay Apify by card. Apify pays out to the publisher. This is separate from sipiteno.com Stripe plans and from x402.

## 5. Store listing

Use the Actor README as the Store description. Keep the honesty lines: these are pre-check signals, not legal advice, and OFAC screening does not include EU/UN/UK lists.

## 6. Smoke test

Run the Actor with the prefilled example. Confirm one dataset item and that the origin response includes `X-Partner: apify` (or `partner` if you used `PARTNER_KEYS`). Confirm a missing secret fails closed with `missing_SIPITENO_PARTNER_KEY`.
