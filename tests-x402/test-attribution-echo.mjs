// Attribution echo on unpaid 402s. UNPAID ONLY: no payment header is ever
// sent, the facilitator fetch stub throws, and nothing settles.
// Flagged test procedure (also safe against production, unpaid probe):
//   curl -sS -D - -X POST https://sipiteno.com/api/x402/agent-payee-checks \
//     -H 'content-type: application/json' \
//     -H 'X-PaidByBots-Ref: paidbybots-probe' \
//     -H 'X-Sipi-Referral: partner-probe' \
//     --data '{"name":"Example Ltd","country":"IE"}'
//   Expect HTTP 402, x402Version 2, PAYMENT-REQUIRED header, response headers
//   X-PaidByBots-Ref / X-Sipi-Referral echoing the sanitized values, and
//   body.attribution.captured with both refs plus the spec link.
// Run: node tests-x402/test-attribution-echo.mjs
import { servePaid, unpaidChallengePayload } from "../api/_lib/x402-paid.mjs";
import {
  parseAttributionHeaders,
  parseReferral,
  attributionEcho,
  ATTRIBUTION_SPEC_URL,
} from "../api/_lib/referral.mjs";
import { injectionScreenTool } from "../api/_lib/x402tools/injection-screen.mjs";

const PAYTO = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

// Sanitization: only slug-shaped values are captured, echoed, or logged.
{
  const req = { headers: { "x-paidbybots-ref": "PaidByBots-Probe", "x-sipi-referral": "partner_1" } };
  const { captured, referrer } = parseAttributionHeaders(req);
  ok(captured.paidbybots_ref === "paidbybots-probe", "paidbybots ref captured lowercased");
  ok(captured.sipi_referral === "partner_1", "sipi referral captured");
  ok(referrer === "partner_1", "sipi referral wins as logged referrer when both present");
  ok(parseReferral({ headers: { "x-paidbybots-ref": "paidbybots" } }) === "paidbybots",
    "paidbybots ref alone becomes the logged referrer on paid success");
  const evil = { headers: { "x-paidbybots-ref": "a\r\nX-Injected: 1", "x-sipi-referral": "Bearer secret-token-value with spaces" } };
  const bad = parseAttributionHeaders(evil);
  ok(Object.keys(bad.captured).length === 0 && bad.referrer === null,
    "header injection and secret-looking values are dropped, never echoed");
  const web = { headers: new Headers({ "X-PaidByBots-Ref": "web-probe" }) };
  ok(parseAttributionHeaders(web).captured.paidbybots_ref === "web-probe",
    "Web Headers (middleware Request) are parsed");
  ok(attributionEcho(null).spec === ATTRIBUTION_SPEC_URL, "echo carries the spec link");
}

// Unpaid servePaid 402: echo in headers and body, v2 shape intact.
{
  const res = mkRes();
  await servePaid(injectionScreenTool, {
    method: "POST",
    url: injectionScreenTool.path,
    headers: {
      "content-type": "application/json",
      "x-paidbybots-ref": "paidbybots-probe",
      "x-sipi-referral": "partner-probe",
    },
    query: {},
    body: { text: "hello" },
  }, res, {
    env: { SIPI_X402_PAY_TO_WALLET: PAYTO },
    fetch: async () => { throw new Error("unpaid test must not fetch"); },
  });
  ok(res.code === 402, `unpaid POST -> 402 (got ${res.code})`);
  ok(res.body && res.body.x402Version === 2, "body stays x402 v2");
  ok(Array.isArray(res.body.accepts) && res.body.accepts[0].network === "eip155:8453",
    "accepts unchanged (Base first)");
  const slim = JSON.parse(Buffer.from(res.h["payment-required"], "base64").toString("utf8"));
  ok(slim.x402Version === 2 && !("attribution" in slim),
    "PAYMENT-REQUIRED header stays protocol-only, no attribution blob");
  ok(res.h["x-paidbybots-ref"] === "paidbybots-probe", "402 header echoes X-PaidByBots-Ref");
  ok(res.h["x-sipi-referral"] === "partner-probe", "402 header echoes X-Sipi-Referral");
  ok(res.h["x-attribution-spec"] === ATTRIBUTION_SPEC_URL, "402 header links the spec");
  const a = res.body.attribution || {};
  ok(a.supported === true && a.spec === ATTRIBUTION_SPEC_URL, "body.attribution flag and spec");
  ok(a.signed_receipt_spec === ATTRIBUTION_SPEC_URL, "body.attribution signed receipt spec link");
  ok(a.captured && a.captured.paidbybots_ref === "paidbybots-probe"
    && a.captured.sipi_referral === "partner-probe", "body.attribution.captured has both refs");
  ok(String(res.h["access-control-allow-headers"]).includes("X-PaidByBots-Ref"),
    "CORS allows X-PaidByBots-Ref");
  ok(String(res.h["access-control-expose-headers"]).includes("X-PaidByBots-Ref"),
    "CORS exposes the echo headers");
}

// No attribution headers: still supported flag, empty capture, no echo headers.
{
  const payload = unpaidChallengePayload(injectionScreenTool, { SIPI_X402_PAY_TO_WALLET: PAYTO });
  ok(payload.body.attribution.supported === true, "middleware payload carries supported flag");
  ok(Object.keys(payload.body.attribution.captured).length === 0, "no headers means empty capture");
  ok(!("X-PaidByBots-Ref" in payload.attributionHeaders), "no echo header without a ref");
  const withReq = unpaidChallengePayload(
    injectionScreenTool,
    { SIPI_X402_PAY_TO_WALLET: PAYTO },
    { headers: new Headers({ "x-paidbybots-ref": "mw-probe" }) },
  );
  ok(withReq.body.attribution.captured.paidbybots_ref === "mw-probe",
    "middleware payload captures the ref");
  ok(withReq.attributionHeaders["X-PaidByBots-Ref"] === "mw-probe",
    "middleware payload returns echo headers");
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
