# RapidAPI listing: Sipiteno Compliance APIs

Honest copy for RapidAPI Studio. Buyers pay RapidAPI by card. RapidAPI proxies each call to `https://sipiteno.com` and sends `X-RapidAPI-Proxy-Secret`. Set that secret on Vercel as `RAPIDAPI_PROXY_SECRET`. Do not put the secret in this repo.

## Title

Sipiteno Compliance Checks

## Short description

Ten live compliance and vendor pre-checks for onboarding, payouts, and agent safety: OFAC names, EU VAT, EORI, FATCA GIIN, IBAN, vendor legal pages, package risk, prompt injection, security.txt, and domain trust.

## Long description

Sipiteno Compliance Checks is a set of HTTP APIs that return structured JSON for a single pre-check. Each endpoint does one job and says what it cannot prove.

- `sanctions-screen` fuzzy-matches a name against the live U.S. Treasury OFAC SDN and Consolidated lists. EU, UN, and UK lists are not included. A hit is a lead for human review.
- `vat-check` validates an EU VAT number against VIES and returns the registered name and address when the member state discloses them.
- `eori-check` validates up to 10 EU EORI numbers against the European Commission EOS service.
- `fatca-giin-check` checks GIIN format and looks the number up on the IRS monthly FFI list snapshot.
- `iban-check` validates IBAN format, length, and mod-97 check digits, plus optional BIC consistency. It does not prove the account exists.
- `vendor-legal-audit` fetches a vendor's public Terms, Privacy, and DPA pages and scores 10 B2B clauses with quoted evidence. Not legal advice.
- `package-guard` checks whether an npm or PyPI package exists, looks typosquatted, or has OSV malware advisories.
- `injection-screen` flags prompt-injection patterns in untrusted text with deterministic rules. No model is called.
- `security-txt-audit` checks a domain's RFC 9116 security.txt.
- `domain-trust` reads RDAP and DNS (SPF, DMARC, age, expiry) and returns allow, review, or block.

These are signals for an agent or analyst. They are not a substitute for the official registry, a bank, or counsel. When an upstream registry is down, the API returns an error instead of a made-up clean result.

OpenAPI 3.0 files for import: `rapidapi/openapi/<name>.json`. Base URL: `https://sipiteno.com`. Paths are `/api/x402/<name>`.

Direct card plans and x402 pay-per-call remain available on sipiteno.com. RapidAPI billing is separate.

## Category

Finance / Data. Closest RapidAPI categories: Financial, Data, and Tools.

## Suggested plans

These are listing suggestions for RapidAPI Studio. RapidAPI collects the card payment.

| Plan | Price | Quota |
| --- | --- | --- |
| BASIC | Free | 50 requests / month |
| PRO | $9.99 / month | 2,000 requests / month |
| ULTRA | $29 / month | 10,000 requests / month |

Overage, if enabled, should stay close to the per-call x402 prices on sipiteno.com ($0.005 to $0.03). Do not advertise unlimited official-registry coverage.

## Auth on the origin

RapidAPI Studio: set the backend URL to `https://sipiteno.com` and keep the proxy secret. On Vercel set `RAPIDAPI_PROXY_SECRET` to the same value RapidAPI shows as the proxy secret. A missing env var disables this path; unpaid public calls still get the existing x402/MPP 402.

## Endpoints

1. GET `/api/x402/sanctions-screen`
2. GET `/api/x402/vat-check`
3. GET `/api/x402/vendor-legal-audit`
4. GET `/api/x402/iban-check`
5. POST `/api/x402/injection-screen`
6. GET `/api/x402/package-guard`
7. GET `/api/x402/eori-check`
8. GET `/api/x402/fatca-giin-check`
9. GET `/api/x402/security-txt-audit`
10. GET `/api/x402/domain-trust`
