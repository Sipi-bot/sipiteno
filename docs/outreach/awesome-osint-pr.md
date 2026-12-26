# Draft: awesome-osint-mcp-servers submission (do not open)

This file is the exact README line and PR text for a future submission to
https://github.com/soxoj/awesome-osint-mcp-servers. Do not open that PR from
this change set. Do not touch the soxoj repository.

Measured on the vendor-risk endpoint (`tools/list`): **9 tools**, all vendor
or counterparty intelligence. Unpaid `tools/call` returns a free preview.

## README line (Public Records & Compliance)

```
- 🆓💰 [Sipiteno Vendor Risk](https://sipiteno.com/mcp/vendor-risk) — Vendor and counterparty pre-clearance from public pages and registries: ToS/Privacy/DPA clause risk, a combined legal+officers+sanctions+domain+IBAN verdict, GDPR privacy-policy gaps, FATCA GIIN, IRS nonprofit EIN, security.txt and ISO MIC. Unpaid MCP calls return a free preview. MCP: https://sipiteno.com/mcp/vendor-risk
```

Format follows CONTRIBUTING: emoji, name, URL, em dash, description under 400
characters, `MCP:` plus the connect URL with no backticks.

## PR title

Add Sipiteno Vendor Risk to Public Records & Compliance

## PR description

```
Adds Sipiteno Vendor Risk, a remote MCP at https://sipiteno.com/mcp/vendor-risk, to Public Records & Compliance.

This is a separate endpoint from https://sipiteno.com/mcp (the mixed catalog) and from https://sipiteno.com/mcp/osint.

Measured tools/list: 9 tools, all on-topic vendor/counterparty lookups:
- vendor_legal_audit: public ToS/Privacy/DPA 10-clause risk with quoted evidence
- counterparty_preclearance: one verdict combining legal-terms risk, domain trust, optional UK officers/PSC, OFAC name screen, and IBAN, each check citing its source
- bundle_vendor_onboarding, privacy_policy_gdpr_gap, cookie_consent_audit
- fatca_giin_check (IRS FFI list), nonprofit_eligibility_check (IRS EO / ProPublica)
- security_txt_audit (RFC 9116), mic_lookup (ISO 10383 snapshot)

Handshake: POST initialize to https://sipiteno.com/mcp/vendor-risk returns sipiteno-vendor-risk-mcp.
Unpaid tools/call returns a free preview (charged=false). Full paid results use x402; no API key.
Not legal advice.
```

## Why this is a new submission

PR #325 was closed on 24 Dec 2026 because `tools/list` on `https://sipiteno.com/mcp`
returned 661 tools, mostly calculators and utilities, and WHOIS/SSL/OFAC/VAT
are already covered by DataNexus MCP and EU & Nordic Open Data MCP.

This endpoint stays at 9 tools, leads with the ToS/Privacy/DPA audit the list
does not already cover, and does not list WHOIS, SSL, DNS, VAT, or standalone
OFAC/IBAN tools.
