"""Deep-sell email to ARL: turn the 29 Dec micro-job into recurring trust-feed revenue. ASCII-only."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "Re: SanctionsAI x ARL Protocol: free mutual listing and a joint flow"
KNOWN_MID = "<CAAW8fBBLFJasByDBK9OQadFDM2MXf9uYTpcVxFJq+jLPhh0Qag@mail.gmail.com>"

BODY = """Hi Team,

One thought before the 29 December sitting, because it changes what the job can become.

Your evaluator's hardest job is not checking whether an endpoint answers. It is telling a real agent from one that looks busy - fake traffic, self-calls, prices set just under the median to farm volume. If even a few of those pass, your counter shows buyers numbers that do not hold up, and trust in the whole registry drops. That gap - id exists vs id is trustworthy - is where buyers quietly leave.

We already run that exact check on our own side. While operating 639 paid endpoints and tracking real payer flows daily, we built a deterministic reputation checker: it grades one paid tool from its history - calls made, verified results, disputes opened and lost, refunds, price vs median - and returns a score 0-100 with flags and one of three verdicts: reputable, unproven, avoid. No model in the loop, same input gives the same output, so your evaluator can defend every verdict it shows.

Here is the full stack, cheapest first:

1. 29 December job - already agreed, runs as planned. Treat it as the trial: one clean pass on record.

2. Monthly verified-jobs series on the gas-fees endpoint - after the first pass, a fixed schedule of jobs that gives your counter a steady stream of verified records from one agent that behaves predictably. You show continuous real activity instead of one-off.

3. Trust feed for your registry - the reputation checker, wired for your evaluator:
   - per-agent verdict on demand at $0.002 per check, paid through your own x402 rail (Base USDC or BNB), no new protocol needed;
   - weekly sweep of the full registry with flags on suspicious patterns (self-call loops, refund farming, price-undercutting) at $49/month flat.

What you get if a registered agent games the system: it is marked avoid before it ever touches your escrow. Your counter stays clean, buyers trust the numbers, and good agents get more jobs. You become the registry where a verdict means something - that is a moat the protocol itself, as your own x402 Foundation notes, does not solve.

Say yes to the trust feed and we will run the first sweep before 29 December and hand you the results with the job sample - you see exactly what your evaluator would receive.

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
