"""Reply to AWS MFA support case 179785606100732 from aws@sipiteno.com (case identity). ASCII-only."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "RE:[CASE 179785606100732] [AWS MFA Support Form Submission]"
KNOWN_MID = "<010001a29a27eebc-4a661537-d92b-4f95-bd81-2d5b8c0b8695-000000@email.amazonses.com>"

BODY = """Hello Jean,

Thank you for the detailed steps.

Status update: as of today, our root user sign-in with the account password and a TOTP code from our authentication app succeeds - we completed two separate console sessions this week without MFA failures. The authentication app is intact and codes are currently accepted.

We have noted your re-sync procedure (two consecutive codes under "Trouble signing in?" -> "Re-sync with AWS servers") and will use it if codes are rejected again after a clock drift.

You can close this case as resolved. If the MFA issue recurs, we will reopen with the exact error message and the alternative-factors path, and reply here with call availability.

For scheduling in case a call is ever needed: Monday to Friday, 10:00 AM to 6:00 PM, Europe/Athens time (UTC+2). The phone number on file is fine to use.

Thank you for the quick turnaround despite the high case volume.

Best regards,
Maryan K.
Sipiteno Ltd
"""

bad = [c for c in SUBJECT + BODY if ord(c) > 126]
if bad:
    print("SEND BLOCKED: non-ASCII:", sorted(set(bad))[:10]); sys.exit(1)

payload = {
    "from": "AWS Ops <aws@sipiteno.com>",
    "to": ["aws-cs-mfa-form@support.aws.com"],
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
