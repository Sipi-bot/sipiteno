# Paid-Call Proof report template (internal, manual review)

Use this template for the $29 Paid-Call Proof report. Copy
`docs/paid-call-proof/evidence-template.json` to a file outside the repository,
fill it in for one call, and run:

```sh
node scripts/paid-call-proof.mjs evidence.json --out report.md
```

This script checks that the evidence is internally consistent; a human reviewer checks it against the source records (receipt or call log).

If you write the report by hand, use the skeleton below and apply the same rule.

## Three required checks

This rule is modeled on the South Korea FSC AI-agent pilot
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
    Bind the signature to the call: `authorization.to` must equal `call.payTo`,
    `call.at` must fall strictly between `validAfter` and `validBefore`, and
    `authorization.nonce` must equal `call.nonce` (or `identity.txHash` must
    equal `call.txHash` when no nonce is recorded). The zero address and the
    retired payTo wallet are always rejected.
  - `identity.type`: `eip191`. Put an EIP-191 `personal_sign` text message in
    `identity.message` and its signature in `identity.signature`. Bind the
    signature to the call: the message must contain `request hash: <call.requestHash>`
    and `response hash: <call.responseHash>` from the independent call record,
    with each label appearing exactly once and the corresponding hash directly
    after it. Either order is accepted. All-zero hashes are rejected. Recorded hashes
    are validated as 64, 96 or 128 hex digests, optionally prefixed with
    `0x`, `sha256:`, `sha512:` or `keccak256:`.
- `identity.txHash` (optional): the transaction hash of the payment, used to
  bind the signature to the call when no nonce is recorded.
- Set `identity.reviewerVerified` to `true` only after confirming that the
  signature belongs to the reported call. The script checks the signature itself.
  Other signature formats, including contract wallets, give "Not proven".

### 2. Authority scope
- `authority.grantedCapUsd`: the maximum amount the user allowed, in USD.
- `authority.amountUsd` and `authority.route`: the amount and route the user authorized.
- `call.amountUsd` and `call.route`: the amount and route of the actual call.
- `call.payTo`: the payment recipient recorded by the independent call record.
  It must match `identity.authorization.to` for EIP-3009 payments.
- `call.at`: the call time from the independent record: Unix seconds (number
  or decimal string) or ISO 8601 with `Z` or an explicit offset. It must fall
  strictly between the authorization's `validAfter` and `validBefore`.
- `call.nonce` and `call.txHash`: the payment nonce and transaction hash from
  the independent record. The signature is bound to the call when the
  authorization nonce matches `call.nonce`, or when `identity.txHash` matches
  `call.txHash`. A recorded nonce that differs always rejects, even when the
  transaction hashes match; differing transaction hashes also reject. Leave
  optional fields empty when not available; empty means absent, never "match
  anything".
- `call.requestHash` and `call.responseHash`: the request and response
  digests of the actual call, from the independent record. Both are required
  for EIP-191 evidence. Both must appear in the signed message after their
  respective labels, and neither may be an all-zero hash.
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
checks are present and verified, the report keeps that verdict, which must be
exactly PASS, FAIL or "unable to check"; any other value gives "Not proven".
If the reviewer has not recorded a verdict, the
report says "Not proven". Record dated evidence the customer can retest for each
of the other checks in `checks`. Never put private keys in the evidence file.

## Report skeleton

```md
# Paid-Call Proof report

This script checks that the evidence is internally consistent; a human reviewer checks it against the source records (receipt or call log).

- Route: <route>
- Generated: <date>
- Verdict: Not proven

## Three required checks (modeled on the South Korea FSC AI-agent pilot, https://fsc.go.kr/eng/pr010101/88498)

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
