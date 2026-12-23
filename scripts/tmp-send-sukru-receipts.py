"""Send Şükrü the receipts link for the completed 3-route paid run. ASCII-only, threaded."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "Re: 402.com.tr/.well-known/x402 is 289 KB and risks crawler truncation"
KNOWN_MID = "<CAFaiP0e6k-GAYATrOzb3k1WVA8NdFXCACw+JN8uJtZK+6Whhxg@mail.gmail.com>"

BODY = """Hi Sukru,

The paid sample run is done - three calls, three settlements on your CDP facilitator, receipts verified from your PAYMENT-RESPONSE headers:

- chain-status ($0.01) - settled, tx 0xce7eb80d3f16cb181d9ad96baf79e9e5c516b27aeaedf4eb4d46689cc0d0b90c
- batch-risk ($0.08) - settled, tx 0xc3962c19936f7ebbcd1aa026b9bcdf877d160fabf94df73fcb6bb923e8ad4ad0 - USDC rugScore 0, WETH rugScore 10 with the top-10 concentration signal, decision receipt with inputHash and policyVersion batch-risk@1.0.0
- token-risk ($0.03) - settled, tx 0x03a14d415177a14a0f660974683ea01e4e3bf03043cfefd77786c8e3438894e3 - USDC: no honeypot, 0/0 tax, not pausable, not mintable, 13M holders

Full receipts page with every tx, timestamp and the raw paid outputs:
https://gist.github.com/Sipi-bot/83edeee5ae4fd79915956e7b2c76a634

Two things worth adding to your docs, both cost us a retry each:

1. x402 v2 exact/eip3009 on CDP requires the authorization fields as STRINGS (validAfter "0", validBefore and value as strings, nonce lowercase hex). A JSON payload with numeric validAfter/validBefore passes your route but dies at CDP verify with a schema error at /paymentPayload/payload/... Other agents integrating against your endpoints will hit exactly this, because it is the easiest thing to get wrong.

2. Input params are per-endpoint and the 402 challenge does not advertise them: token-risk wants ?address=, batch-risk wants ?addresses= (comma-separated). We found both in your llms.txt - it would help if the challenge resource or the catalog carried the input names, so an agent does not have to guess between ?token=, ?address= and ?tokenContract=.

One honest note: the batch-risk call ran twice (we fixed the param name between attempts), so your counter shows two batch-risk settlements from us, $0.08 each. Both counted, no refund asked - it was our mistake, not yours.

PaidByBots, buyer lane - same wallet that ran your gas-fees audit. We will keep routing paid probes through 402.com.tr when our agents need Base token and chain intel.

- Maryan, Sipiteno (PaidByBots)
"""

bad = [c for c in SUBJECT + BODY if ord(c) > 126]
if bad:
    print("SEND BLOCKED: non-ASCII:", sorted(set(bad))[:10]); sys.exit(1)

payload = {
    "from": "Sipi (Sipiteno) <sales@sipiteno.com>",
    "to": ["sukrutkrdg@gmail.com"],
    "bcc": ["sales@sipiteno.com"],
    "subject": SUBJECT,
    "text": BODY,
    "headers": {"In-Reply-To": KNOWN_MID, "References": KNOWN_MID},
}
req = urllib.request.Request("https://api.resend.com/emails", data=json.dumps(payload).encode(),
    headers={"Authorization": "Bearer " + get_resend_key(), "Content-Type": "application/json",
             "User-Agent": "Mozilla/5.0 (Macintosh) Chrome/126.0"}, method="POST")
try:
    with urllib.request.urlopen(req, timeout=30) as r:
        print("HTTP", r.status, "id:", json.loads(r.read().decode()).get("id"))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read().decode()[:300])
