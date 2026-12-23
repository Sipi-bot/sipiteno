"""Notify ARL: ERC-8004 agent id minted on Base (owner-approved Path 1). ASCII-only, one recipient."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "Re: SanctionsAI x ARL Protocol: free mutual listing and a joint flow"
KNOWN_MID = "<CAAW8fBBLFJasByDBK9OQadFDM2MXf9uYTpcVxFJq+jLPhh0Qag@mail.gmail.com>"

BODY = """Hi Team,

Done - the registration is on chain, not simulated.

- Transaction: 0x9cc3e42249e8c4348f1f54575d55cf0ce563962fc98d4224f7e0153c4f16411e (Base, status success, block 73448183)
- Agent id: 1240135
- Owner of the id: 0x7875afC948336F767d5dcbB6824Bbf7D5d5B1145 (our ops wallet, the path we offered as the fallback)
- Registration file: byte-identical to the one you provided - on-chain tokenURI decodes to it; arl block unchanged (payTo and facilitator 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85, scheme upto, unitPrice 2000)

Read the id back on your side and link the public counter whenever ready. If your counter strictly requires the id owner to equal payTo, tell us and we will register from 0xe30f the moment its gas lands - the second id will point to the same endpoint and payTo, and you can keep whichever fits.

Micro-job: we are ready for the 29 December sitting. The evaluator and escrow addresses you gave are noted, and the gas-fees endpoint has been live and paid all week (real external payers, receipts available on request).

- Maryan, Sipiteno (PaidByBots)
"""

bad = [c for c in SUBJECT + BODY if ord(c) > 126]
if bad:
    print("SEND BLOCKED: non-ASCII:", sorted(set(bad))[:10]); sys.exit(1)

payload = {
    "from": "Sipi (Sipiteno) <sales@sipiteno.com>",
    "to": ["team@arlcoin.io"],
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
