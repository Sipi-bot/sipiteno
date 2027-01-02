# XRPL redelivery runbook (support)

Scope: an XRPL payment (X-RPPL-TX) arrived on-chain but the buyer did not get
their result: refused because the replay store was down, duplicate redemption,
or the tool run failed after the payment (424/502/throw).

Also covered: a validated payment to our XRPL address that was refused because
it failed, was partial or underpaid, used an unaccepted IOU, or failed the nonce
or redemption-secret check.

We do NOT promise automatic refunds. The manual options are: redeliver the
result once, or credit the payer. Never redeliver twice.

## 1. Find the refusal records

Every refusal writes:

- `console.error` structured JSON: `{"event":"xrpl_refusal","tx_hash":...,"tool":...,"reason":...,"status":...}`
  (Vercel function logs; search for `xrpl_refusal`).
- `billing_audit` in Postgres (primary): `key_id` = tx hash, `route` = JSON with
  tool, reason, status, payer, delivered drops, nonce id. Query:
  `SELECT * FROM public.billing_audit WHERE key_id = '<tx hash>' ORDER BY at DESC;`
- KV/Upstash list `sipi:bill:audit:<tx hash>` when Postgres was down and
  `KV_REST_API_URL`/`KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) are set.

The reconciliation status is also returned to the buyer in the refusal response:
`"reconciliation": {"logged": true, "reference": "<tx hash>"}`.

## 2. Verify the ledger transaction

1. POST to `https://xrplcluster.com`:
   `{"id":"x","method":"tx","params":[{"transaction":"<tx hash>","binary":false}]}`
2. Confirm: `validated: true`, `meta.TransactionResult === "tesSUCCESS"`,
   `TransactionType === "Payment"`, `Destination` = the XRPL payTo wallet
   (`XRPL_PAY_TO`), `meta.delivered_amount` >= the quoted drops, and the memo
   contains the nonce for that request (`<slug>:<nonce>`).
3. Cross-check the payer address from the buyer's message against `rpc.Account`.

## 3. Verify the requester is the payer

The tx memo and hash are public, so the tx hash alone proves nothing about who
is asking. Do not ask the buyer to send the private redemption secret by email.
Verify that the requester controls the paying XRPL account shown as Account on
the ledger. If the requester presents only the public hash or memo, refuse:
anyone can read the ledger.

## 4. Redeliver once or credit, then record

- Check the call log for the tx hash and the audit rows for both the uppercase
  and lowercase forms of the hash. In production Supabase, audit rows are in
  sipiteno_app.billing_audit. If the result was already delivered, redelivered
  or credited, do not redeliver.
- Redeliver the tool result manually ONCE for the exact quoted request, or
  credit by prior agreement. Never re-run the tool twice for one tx hash.
- Record the action: add one `billing_audit` row for the tx hash with
  `route` = JSON `{"reason":"manual_redelivery"|"manual_credit","by":"<operator>",
  "at":"<iso>"}` using the same insert path, so the audit list shows the
  resolution next to the refusal.
