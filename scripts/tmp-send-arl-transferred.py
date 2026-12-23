"""Notify ARL: agent id 1240135 transferred to payTo wallet. ASCII-only, one recipient."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "Re: SanctionsAI x ARL Protocol: free mutual listing and a joint flow"
KNOWN_MID = "<CAAW8fBBLFJasByDBK9OQadFDM2MXf9uYTpcVxFJq+jLPhh0Qag@mail.gmail.com>"

BODY = """Hi Team,

Moved. transferFrom went on chain and I verified ownerOf after it:

- Transaction: 0x82ad13d88c05203512c8b354ec7c0bc920f944bab26d550c1e341cd619f6e08f (Base, status success)
- Agent id 1240135 is now owned by 0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85 (the payTo wallet), read back on chain
- Registration file unchanged: same endpoint, same arl block

So on 29 December you can open the job with provider 0xe30f...4b85 and agent id 1240135, and buyers see one consistent story: id owner = payTo = the address they pay. That was the clean setup you described, and now it is the live state.

Star on armanalabsai/arlcoin.io from Sipi-bot was done when you first asked, and it stays. Telegram and X follows follow once our lanes are back in session.

See you at the 29 December sitting.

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
