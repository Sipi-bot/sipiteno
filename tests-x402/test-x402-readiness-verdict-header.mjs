// tests-x402/test-x402-readiness-verdict-header.mjs — x402 v2 PAYMENT-REQUIRED header support
// in x402-readiness-verdict (bug reported by @Agorean_ai, 30 Dec 2026: header-only walls scored 25/100).
import { readinessVerdict, fetchWall, decodePaymentRequiredHeader, resolveChallenge } from "../api/_lib/x402tools/x402-readiness-verdict.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const NOW = Date.parse("2026-12-30T15:00:00.000Z");
const URL = "https://seller.example/buy/item";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const crit = (v, id) => v.criteria.find((c) => c.id === id);

const challenge = {
  x402Version: 2, error: "Payment required",
  accepts: [{ scheme: "exact", network: "eip155:8453", amount: "10000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: "0xE781575F774ae8ec629249d44aeFd252b52b3CdF", maxTimeoutSeconds: 300 }],
};
// Agorean-style body: JSON, but no x402Version / accepts (requirements live only in the header)
const agoreanBody = { extensions: { reviews: {} }, error: { code: "payment_required", message: "Payment required: pay the PAYMENT-REQUIRED header with an x402 client." } };

const base = {
  url: URL, reachable: true, status: 402, final_url: URL, content_type: "application/json",
  bytes: 900, www_authenticate_count: 1,
  www_authenticate: 'Payment id="abc", realm="seller", method="tempo", intent="charge"',
  body_text: "json", body_json: null,
  payment_required: null,
  access_control_allow_origin: "*",
  reason: null,
};

// decoder
ok("decode standard base64", decodePaymentRequiredHeader(b64(challenge)).value?.x402Version === 2);
ok("decode base64url", decodePaymentRequiredHeader(b64url({ ...challenge, note: "?>?>??" })).ok === true);
ok("decode unpadded", decodePaymentRequiredHeader(b64(challenge).replace(/=+$/, "")).ok === true);
ok("decode with whitespace", decodePaymentRequiredHeader("  " + b64(challenge) + "\n").ok === true);
ok("decode junk does not throw", decodePaymentRequiredHeader("!!!not base64%%%").ok === false);
ok("decode base64 of non-JSON", decodePaymentRequiredHeader(Buffer.from("hello world").toString("base64")).ok === false);
ok("decode absent", decodePaymentRequiredHeader(null).present === false);
ok("decode JSON array rejected", decodePaymentRequiredHeader(b64([1, 2])).ok === false);

// 1. header-only v2 (body JSON without accepts)
const h1 = readinessVerdict({ url: URL }, { ...base, body_json: agoreanBody, body_text: JSON.stringify(agoreanBody), payment_required: b64(challenge) }, NOW);
ok("header-only: version from header", crit(h1, "x402_version_2").ok === true && crit(h1, "x402_version_2").evidence.includes("PAYMENT-REQUIRED header"));
ok("header-only: amount from header", crit(h1, "amount_sane").ok === true);
ok("header-only: payTo from header", crit(h1, "pay_to_address").ok === true);
ok("header-only: challenge shape from header", crit(h1, "challenge_body_json").ok === true);
ok("header-only: score 100 with tempo + CORS", h1.score === 100 && h1.verdict === "pass");
ok("header-only: no consistency criterion (body has no challenge)", !crit(h1, "challenge_header_body_consistent"));

// 1b. header-only v2 with empty / non-JSON body
const h1b = readinessVerdict({ url: URL }, { ...base, body_json: null, body_text: "", content_type: null, payment_required: b64url(challenge) }, NOW);
ok("header-only, empty body: shape criteria decided", h1b.criteria.filter((c) => c.ok === null).length === 0);
ok("header-only, empty body: score 100", h1b.score === 100);

// 1c. Agorean capture shape: no WWW-Authenticate, no ACAO -> only those two fail
const h1c = readinessVerdict({ url: URL }, { ...base, body_json: agoreanBody, payment_required: b64(challenge), www_authenticate_count: 0, www_authenticate: null, access_control_allow_origin: undefined }, NOW);
ok("agorean shape: 6/8 = 75", h1c.score === 75);
ok("agorean shape: failing are tempo + cors", h1c.criteria.filter((c) => c.ok === false).map((c) => c.id).sort().join(",") === "cors_challenge_readable,www_authenticate_single_tempo");

// 2. body-only v1/v2 (no header) unchanged
const b2 = readinessVerdict({ url: URL }, { ...base, body_json: challenge }, NOW);
ok("body-only: pass 100", b2.score === 100 && b2.verdict === "pass");
ok("body-only: evidence says body", crit(b2, "x402_version_2").evidence === "body x402Version=2");
const v1body = { x402Version: 1, accepts: [{ scheme: "exact", network: "base", maxAmountRequired: "10000", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: "0xE781575F774ae8ec629249d44aeFd252b52b3CdF" }] };
const b2v1 = readinessVerdict({ url: URL }, { ...base, body_json: v1body }, NOW);
ok("body-only v1: version 1 still fails x402_version_2", crit(b2v1, "x402_version_2").ok === false);

// 3. both forms
const both = readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: b64(challenge) }, NOW);
ok("both agree: consistency passes", crit(both, "challenge_header_body_consistent")?.ok === true);
ok("both agree: score 100", both.score === 100 && both.verdict === "pass");
const caseOnly = readinessVerdict({ url: URL }, { ...base, body_json: { ...challenge, accepts: [{ ...challenge.accepts[0], payTo: challenge.accepts[0].payTo.toLowerCase() }] }, payment_required: b64(challenge) }, NOW);
ok("both, payTo differs only by case: consistent", crit(caseOnly, "challenge_header_body_consistent")?.ok === true);
const conflictHdr = { ...challenge, accepts: [{ ...challenge.accepts[0], amount: "990000", payTo: "0x" + "b".repeat(40) }] };
const conf = readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: b64(conflictHdr) }, NOW);
ok("both conflict: reported", crit(conf, "challenge_header_body_consistent")?.ok === false);
ok("both conflict: evidence shows both sides", crit(conf, "challenge_header_body_consistent").evidence.includes("990000") && crit(conf, "challenge_header_body_consistent").evidence.includes("10000"));
ok("both conflict: verdict fail", conf.verdict === "fail");

// 4. malformed header
const m1 = readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: "%%%garbage%%%" }, NOW);
ok("malformed header + body challenge: body still scored, 100", m1.score === 100 && !crit(m1, "challenge_header_body_consistent"));
const m2 = readinessVerdict({ url: URL }, { ...base, body_json: null, body_text: "<html>", content_type: "text/html", payment_required: "%%%garbage%%%" }, NOW);
ok("malformed header + non-JSON body: shape criteria unverifiable", m2.criteria.filter((c) => c.ok === null).length === 4);
const m3 = readinessVerdict({ url: URL }, { ...base, body_json: agoreanBody, payment_required: Buffer.from("not json").toString("base64") }, NOW);
ok("malformed header + JSON body without accepts: fails like before", crit(m3, "x402_version_2").ok === false && crit(m3, "challenge_body_json").ok === false);
const m4 = readinessVerdict({ url: URL }, { ...base, body_json: agoreanBody, payment_required: b64(challenge).slice(0, 200) }, NOW);
ok("truncated header base64: treated as malformed, no crash", m4.criteria.length > 0);

// 5. no requirements anywhere
const n1 = readinessVerdict({ url: URL }, { ...base, body_json: agoreanBody, payment_required: null }, NOW);
ok("no requirements: version/amount/payTo/shape fail", ["x402_version_2", "amount_sane", "pay_to_address", "challenge_body_json"].every((id) => crit(n1, id).ok === false));
ok("no requirements: price unreadable", crit(n1, "payment_price_readable").ok === false);
ok("resolveChallenge none", resolveChallenge({ ...base, body_json: agoreanBody }).source === null);

// fetchWall keeps the full header and reads the name case-insensitively
const longHdr = b64({ ...challenge, extensions: { pad: "x".repeat(3000) } });
const fakeFetch = async () => new Response(JSON.stringify(agoreanBody), { status: 402, headers: { "content-type": "application/json", "Payment-Required": longHdr } });
const rec = await fetchWall("https://example.com/buy/x", fakeFetch);
ok("fetchWall reachable", rec.reachable === true && rec.status === 402);
ok("fetchWall keeps full PAYMENT-REQUIRED header", rec.payment_required === longHdr);
const fv = readinessVerdict({ url: "https://example.com/buy/x" }, rec, NOW);
ok("fetchWall record scores header challenge", crit(fv, "amount_sane").ok === true && crit(fv, "pay_to_address").ok === true);

// SSRF guard still blocks private targets
let loopbackFetched = false;
const blocked = await fetchWall("https://127.0.0.1/x", async () => { loopbackFetched = true; return new Response("x"); });
ok("SSRF guard still blocks loopback before any fetch", blocked.reachable === false && loopbackFetched === false);
let localFetched = false;
const blocked2 = await fetchWall("https://localhost/x", async () => { localFetched = true; return new Response("x"); });
ok("SSRF guard still blocks localhost before any fetch", blocked2.reachable === false && localFetched === false);

console.log(`\nheader tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
