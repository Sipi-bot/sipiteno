# Paid-Call Proof report template (internal, manual review)

Use this template for the $29 Paid-Call Proof report. Copy
`docs/paid-call-proof/evidence-template.json` to a file outside the repository,
fill it in for one call, and run:

```sh
node scripts/paid-call-proof.mjs evidence.json --out report.md
```

If you write the report by hand, use the skeleton below and apply the same rule.

## Three required checks

This rule is modeled on South Korea FSC AI-agent pilot
(https://fsc.go.kr/eng/pr010101/88498). If any required field is missing or
unverifiable, the verdict is "Not proven", never PASS.

### 1. Agent identity
- Paying wallet: the address of the wallet that paid.
- `call.payer`: the payer recorded for this call, taken from the payment
  evidence. It must match the paying wallet.
- Signature evidence: the script supports two formats:
  - `identity.type`: `base-usdc-eip3009`. Put the x402 payment's
    `payload.authorization` object (`from`, `to`, `value`, `validAfter`,
    `validBefore`, `nonce`) in `identity.authorization`, and put
    `payload.signature` in `identity.signature`. This is for native USDC on Base.
  - `identity.type`: `eip191`. Put an EIP-191 `personal_sign` text message in
    `identity.message` and its signature in `identity.signature`.
- Set `identity.reviewerVerified` to `true` only after confirming that the
  signature belongs to the reported call. The script checks the signature itself.
  Other signature formats, including contract wallets, give "Not proven".

### 2. Authority scope
- `authority.grantedCapUsd`: the maximum amount the user allowed, in USD.
- `authority.amountUsd` and `authority.route`: the amount and route the user authorized.
- `call.amountUsd` and `call.route`: the amount and route of the actual call.
- The call stayed inside the scope only if the paid amount equals the authorized
  amount, does not exceed the cap, and the routes match exactly.
- Set `authority.reviewerVerified` to `true` only after checking the grant record.

### 3. Final user approval
- `humanApproval.recordReference`: a reference to the human approval record.
  Avoid putting private personal details in the reference.
- Set `humanApproval.reviewerVerified` to `true` only after confirming that a
  human approved this call. The script checks that the reference and the
  reviewer's confirmation are present; it does not retrieve the record.

## Verdict

Before delivery, re-read the relevant x402 catalogs live (Bazaar, PayAI, and any
other catalog the route appears in). Never rely on a stored listing.

Put the manual review's verdict in `reviewerVerdict`. When all three required
checks are present and verified, the report keeps that verdict (PASS, FAIL,
unable to check, and so on). If the reviewer has not recorded a verdict, the
report says "Not proven". Record dated evidence the customer can retest for each
of the other checks in `checks`. Never put private keys in the evidence file.

## Report skeleton

```md
# Paid-Call Proof report
- Route: <route>
- Generated: <date>
- Verdict: Not proven

## Three required checks (modeled on South Korea FSC AI-agent pilot, https://fsc.go.kr/eng/pr010101/88498)

### 1. Agent identity
- Paying wallet: <paying wallet>
- Signature evidence: <signed data and signature>
- Identity verified: <yes or no>

### 2. Authority scope
- Granted cap (USD): <cap>
- Authorized amount (USD): <amount>
- Authorized route: <route>
- Actual call: <amount and route>
- Call stayed inside the granted scope: <yes, no or not established>

### 3. Final user approval
- Human approval record reference: <reference>
- Reviewer verified the human approval record: <yes or no>

## Other manual checks
- Discovery: <dated evidence, or unable to check>
- Price and payTo match: <dated evidence, or unable to check>
- Unpaid 402: <dated evidence, or unable to check>
- Usable preview: <dated evidence, or unable to check>
- Receipt path: <dated evidence, or unable to check>
- Marker readiness: <dated evidence, or unable to check>

## Why the verdict is Not proven
<each missing or unverifiable field; omit this section if all fields are verified>
```
