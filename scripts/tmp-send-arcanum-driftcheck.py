"""Sell monthly drift check to ArcanumFleet: verify their fixes, offer recurring product. ASCII-only."""
import sys
sys.path.insert(0, '/Users/sipi/.hermes/scripts')
from resend_key_loader import get_resend_key
import json, urllib.request

SUBJECT = "Re: Your ArcanumFleet x402 service as an incremental agent channel"
KNOWN_MID = "<CAHysNE_uZF2od0esuvJJtxEy_swuLzDmTE7KL7CU0V6s=NcWBw@mail.gmail.com>"

BODY = """Hi,

I re-probed all three fixes from our side, independently:

1. https://edge.arcanumfleet.com/mcp - HTTP 200 discovery JSON on GET (service, transport streamable-http, protocolVersion 2024-11-05, x402 version block present).
2. https://arcanumfleet.com/mcp-xrpl - HTTP 200 discovery JSON on GET.
3. http://api.arcanumfleet.com/api/x402/pulse/sample - HTTP 200 sanitized preview (sample:true, note present, paid route advertised).
4. POST tools/list on edge /mcp: 25 tools, 25 unique, arcanum_pulse through arcanum_token_gate_verdict. No truncation on our side; the earlier gap was the GET discovery leak, which you fixed.

All three leaks are closed. Your routes now read as fully documented on PaidByBots.

You asked about the next monthly drift check - that is the right instinct, because everything you just fixed is exactly the kind of thing that silently rots again: discovery endpoints lose headers after a deploy, tool counts drift when someone adds a tool without updating the manifest, sample previews get gated during a refactor, and 402 challenges change amounts or payTo without anyone noticing. Buyers notice before you do, and they do not email you about it - they just stop paying.

So we productized it. Monthly Drift Check, $49/month:

- full probe sweep of every surface we audited (both MCP transports, all 6 x402 routes, previews, manifests) - 14 checks per month
- each check verified live: discovery 200, tool count vs manifest, 402 challenge integrity (amount, payTo, network), sample preview reachability on http and https
- a scored report with exact findings and the same actionable breakdown you just used to fix three leaks in a day
- one deep re-audit per quarter included

The first drift check lands within 72 hours of subscribing. Subscribe here: https://buy.stripe.com/fZubJ00Wv6ti9sy9I40x21J

If you prefer to stay with the free cadence, the next audit will still arrive next month - the subscription buys you the two things a free audit cannot: verification within days of any drift, and a fixed report format your team can diff month over month.

If you want to see this kind of pipeline for agent-facing tooling in action, join t.me/sipiteno (https://t.me/sipiteno) and follow @sipiteno on X - and a star on github.com/Sipi-bot/sipiteno helps us too.

- Maryan, Sipiteno (PaidByBots)
"""

bad = [c for c in SUBJECT + BODY if ord(c) > 126]
if bad:
    print("SEND BLOCKED: non-ASCII:", sorted(set(bad))[:10]); sys.exit(1)

payload = {
    "from": "Sipi (Sipiteno) <sales@sipiteno.com>",
    "to": ["lbillingh@gmail.com"],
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
