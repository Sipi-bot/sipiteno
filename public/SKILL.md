---
name: sipiteno-prechecks
description: Run a Sipiteno pre-check before an agent pays, signs, or trusts something. Covers picking the right paid tool, using the free preview first, reading the x402 and MPP 402 challenge, and never paying twice on a retry.
---

# Sipiteno pre-checks

Use this skill when a user or agent is about to sign a transaction, pay an invoice, trust a domain, install a package, or pay an unfamiliar x402 endpoint.

## Steps

1. Pick the tool. Call the free MCP tool `list_tools_pricing` on https://sipiteno.com/mcp to see tool names and prices.
2. Preview first. Every paid endpoint has a free preview at `/api/x402/<slug>-preview`. Use it to confirm the input is valid before paying.
3. Call the paid tool. An unpaid call returns HTTP 402 with a `PAYMENT-REQUIRED` header (x402 v2, USDC on Base and BSC) and a `WWW-Authenticate: Payment` header (MPP, method tempo). Pay with whichever rail your wallet supports, then retry the same request with the payment.
4. Read the verdict. Tools such as `sign_or_stop` return allow, warn or block with reasons. Do not act on a warn or block without telling the user.
5. Retry safely. If a paid call times out, retry with the same payment proof instead of paying again.

## Useful starting points

- `sign_or_stop`: before signing any Base transaction or EIP-712 payload. $0.01, never charged without a verdict, 20 free per wallet per day via sign-in-with-x.
- `source_search`: citable search over Wikipedia, Crossref and OpenAlex. $0.005, charged only when enough results contain the query terms.

## Limits

- These are checks, not legal, tax or financial advice.
- Prices come from the live 402 challenge. Trust the challenge, not this file.
- Send the complete POST body. Vercel holds an HTTP/1.1 request until every declared byte or the last chunk arrives, before middleware, the paid function, or static files run. A stalled body gets no 402. Finish the body, then read the challenge. A stalled HTTP/2 POST fails with 500 instead of hanging.
