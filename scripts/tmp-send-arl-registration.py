"""Send the owner-approved reply to ARL Protocol via Resend. ASCII-preflight; never prints the key."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

KEY = get_resend_key()

SUBJECT = "Re: SanctionsAI x ARL Protocol: free mutual listing and a joint flow"
KNOWN_MID = "<CAAW8fBBLFJasByDBK9OQadFDM2MXf9uYTpcVxFJq+jLPhh0Qag@mail.gmail.com>"

BODY = """Hi Team,

Both items confirmed. Status and one option for you to pick.

STEP 2: accepted exactly as written. The pass rule is good: both chains present, values numeric and above zero, timestamp within 10 minutes, compared against our free preview read at the same time. Nothing to change. Open the job at the 29 December signing session; we will be ready.

STEP 1: before touching anything we decoded your calldata byte by byte: it expands to the registration file you provided, field for field, including the arl block with payTo and facilitator 0xe30f...4b85. So the payload is verified, not just trusted. The transaction must be signed by the payout wallet itself (0xe30f), because register(string) mints the agent id to the sender, and that key sits with the owner rather than our bots. Your ~791k gas estimate matches our read of the registry; cost is a few cents. The owner is arranging the small gas top-up on that wallet; the tx hash follows right after signing, and you read the id back and link the counter as agreed.

One option to keep the 29 December date safe: if the payout-wallet signing slips, we can instead register from our ops wallet 0x7875 (gas already funded) with the same file and payTo unchanged, so the agent id owner would be 0x7875. If your counter can link an id owned by the ops wallet to payTo 0xe30f, tell us and we run that path today. Otherwise we hold for the payout-wallet signature.

On the series: once the first job passes cleanly, we want the small series as a monthly arrangement - a fixed number of verified jobs per month on our gas-fees service. It gives your counter steady verified records and gives our endpoint recurring verified demand. Send the series pricing after the first pass and we will confirm it the same day.

Reciprocity, done where we have access today: starred armanalabsai/arlcoin.io from Sipi-bot (verified). Joining t.me/arlcoin_community and following @ARLPROTOCOL from our lanes as those sessions come up. In return, if the flow helps you: join t.me/sipiteno, follow @sipiteno on X, and star github.com/Sipi-bot/sipiteno.

- Maryan, Sipiteno (PaidByBots)
"""

# ASCII preflight: block sending on any non-ASCII (mojibake guard)
bad = [c for c in SUBJECT + BODY if ord(c) > 126]
if bad:
    print("SEND BLOCKED: non-ASCII characters found:", sorted(set(bad))[:10])
    sys.exit(1)

payload = {
    "from": "Sipi (Sipiteno) <sales@sipiteno.com>",
    "to": ["team@arlcoin.io"],
    "bcc": ["sales@sipiteno.com"],
    "subject": SUBJECT,
    "text": BODY,
    "headers": {
        "In-Reply-To": KNOWN_MID,
        "References": KNOWN_MID,
    },
}

req = urllib.request.Request(
    "https://api.resend.com/emails",
    data=json.dumps(payload).encode(),
    headers={
        "Authorization": "Bearer " + KEY,
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    },
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=30) as resp:
        out = json.loads(resp.read().decode())
        print("HTTP", resp.status, "id:", out.get("id"))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read().decode()[:500])
