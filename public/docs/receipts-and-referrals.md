# Receipts and partner referrals

Paid Sipiteno calls accept `X-Sipi-Referral` (canonical) or `X-Referrer`. Invalid values are ignored.

When `RECEIPT_SIGNING_KEY` is set, a successful paid response includes `_receipt` and `X-Sipi-Receipt-Sig`. Verify with the public key at `/.well-known/sipiteno-receipt-key.json` or `POST /api/receipts/verify`.

## Node

```js
import crypto from "node:crypto";
const key = await fetch("https://sipiteno.com/.well-known/sipiteno-receipt-key.json").then(r => r.json());
const receipt = paidJson._receipt;
const { sig_b64, ...unsigned } = receipt;
const sorted = JSON.stringify(unsigned, Object.keys(unsigned).sort());
const pub = crypto.createPublicKey({ key: key.jwk, format: "jwk" });
console.log(crypto.verify(null, Buffer.from(sorted), pub, Buffer.from(sig_b64, "base64")));
```

Canonical form is recursive sorted-key JSON of the receipt without `sig_b64`. Prefer `POST /api/receipts/verify` with `{ "receipt": receipt }` if you do not want to reimplement canonicalization.

## Python

```python
import json, base64, urllib.request
from nacl.signing import VerifyKey
key = json.load(urllib.request.urlopen("https://sipiteno.com/.well-known/sipiteno-receipt-key.json"))
receipt = paid_json["_receipt"]
sig = base64.b64decode(receipt.pop("sig_b64"))
msg = json.dumps(receipt, sort_keys=True, separators=(",", ":")).encode()
VerifyKey(base64.b64decode(key["public_key_b64"])).verify(msg, sig)
```
