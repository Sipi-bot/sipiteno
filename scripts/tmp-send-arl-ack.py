"""ARL: acknowledge their terms - no sweep before 29 Dec, series after clean job, trust feed shelved. ASCII-only."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "Re: SanctionsAI x ARL Protocol: free mutual listing and a joint flow"
KNOWN_MID = "<CAAW8fBDWj_ex+Lwmud1Qj=FsWFN_0tOBkK0zEknup8JsSD_+4Q@mail.gmail.com>"

BODY = """Hi Team,

Understood on all three points, and thank you for the direct answer on the trust feed - that is exactly the kind of clarity that makes planning easy on our side.

1. The 29 December job runs as agreed, provider 0xe30f...4b85, agent id 1240135. Nothing changes.
2. The monthly gas-fees series: we will come back with a concrete size after the first job passes cleanly, as you suggest.
3. No sweep before the 29th - confirmed. We will not run any checks against your registry until there is an agreement behind them, and the trust feed is shelved until you revisit it. Nothing for you to decide now.

On visibility: the star on armanalabsai/arlcoin.io from Sipi-bot is in place and stays. Telegram and X follows will follow once our lanes are back in session.

Good luck with the AI Cost Guardian build. See you at the 29 December sitting.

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
