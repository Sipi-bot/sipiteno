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
ok("malformed header + body challenge: body scored, but unusable header fails verdict (QA P1)", m1.verdict === "fail" && crit(m1, "payment_required_header_valid").ok === false && crit(m1, "amount_sane").ok === true);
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


// ---- QA fix round 1 ----
const hv = (v) => crit(v, "payment_required_header_valid");
// P1: present but unusable header -> exactly one failing criterion carrying the decoder error
const p1cases = {
  "garbage": "%%%garbage%%%",
  "base64 of non-JSON": Buffer.from("not json").toString("base64"),
  "base64 of array": b64([challenge]),
  "base64 of null": b64(null),
  "empty accepts": b64({ x402Version: 2, accepts: [] }),
  "two comma-joined identical headers": b64(challenge) + ", " + b64(challenge),
  "two comma-joined different headers": b64(challenge) + ", " + b64({ ...challenge, accepts: [{ ...challenge.accepts[0], amount: "20000" }] }),
};
for (const [name, hdr] of Object.entries(p1cases)) {
  const v = readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: hdr }, NOW);
  const failing = v.criteria.filter((c) => c.id === "payment_required_header_valid");
  ok("P1 " + name + ": one failing header criterion", failing.length === 1 && failing[0].ok === false);
  ok("P1 " + name + ": error in evidence", failing.length === 1 && /not a usable x402 challenge: ".+"/.test(failing[0].evidence));
  ok("P1 " + name + ": verdict fail", v.verdict === "fail");
  ok("P1 " + name + ": body still scored", crit(v, "amount_sane").ok === true && crit(v, "pay_to_address").ok === true);
}
ok("P1 comma-joined error names multiple headers", hv(readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: b64(challenge) + ", " + b64(challenge) }, NOW)).evidence.includes("comma-joined"));
// body-only: criterion not added
ok("body-only: no header-valid criterion", !hv(readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: null }, NOW)));
ok("body-only: score 100 unchanged", readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: null }, NOW).score === 100);

// P2-1: non-scalar fields and deep nesting never throw
const badPayTo = b64({ ...challenge, accepts: [{ ...challenge.accepts[0], payTo: { toString: null } }] });
let threw = null;
try {
  const v = readinessVerdict({ url: URL }, { ...base, body_json: null, body_text: "", payment_required: badPayTo }, NOW);
  ok("payTo object: header flagged invalid", hv(v) && hv(v).ok === false && hv(v).evidence.includes("payTo is not a scalar"));
  const vb = readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: badPayTo }, NOW);
  ok("payTo object + body challenge: fail, no throw", vb.verdict === "fail" && hv(vb).ok === false);
} catch (e) { threw = e; }
ok("payTo object does not throw", threw === null);
const deep = (n) => "[".repeat(n) + "1" + "]".repeat(n);
const deepAmt = Buffer.from('{"x402Version":2,"accepts":[{"scheme":"exact","network":"eip155:8453","amount":' + deep(3500) + ',"payTo":"0xE781575F774ae8ec629249d44aeFd252b52b3CdF"}]}').toString("base64");
const deepVer = Buffer.from('{"x402Version":' + deep(12000) + ',"accepts":[{"scheme":"exact","amount":"10000","payTo":"0xE781575F774ae8ec629249d44aeFd252b52b3CdF"}]}').toString("base64");
for (const [name, hdr] of [["deep amount", deepAmt], ["deep x402Version", deepVer]]) {
  let t = null; let v = null;
  try { v = readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: hdr }, NOW); } catch (e) { t = e; }
  ok(name + " does not throw", t === null);
  ok(name + " flagged invalid", v && hv(v) && hv(v).ok === false && hv(v).evidence.includes("nesting"));
}
for (const bad of [{ toString: null }, 42, ["x"], Symbol.iterator]) {
  let t = null; let d = null;
  try { d = decodePaymentRequiredHeader(bad); } catch (e) { t = e; }
  ok("decoder non-string does not throw", t === null && d && d.ok === false);
}
// body with hostile payTo object (base could throw) does not throw
try { readinessVerdict({ url: URL }, { ...base, body_json: { ...challenge, accepts: [{ ...challenge.accepts[0], payTo: { toString: null } }] } }, NOW); ok("body payTo object does not throw", true); } catch { ok("body payTo object does not throw", false); }

// P2-2: header-first label
const both2 = readinessVerdict({ url: URL }, { ...base, body_json: challenge, payment_required: b64(challenge) }, NOW);
ok("both forms: version evidence names header", crit(both2, "x402_version_2").evidence.startsWith("PAYMENT-REQUIRED header x402Version="));

// P2-3: conflict lists only differing fields with option index
const o1 = challenge.accepts[0];
const two = { ...challenge, accepts: [o1, { ...o1, network: "eip155:56", payTo: "0x" + "c".repeat(40) }] };
const twoB = { ...challenge, accepts: [o1, { ...o1, network: "eip155:56", payTo: "0x" + "d".repeat(40) }] };
const c3 = readinessVerdict({ url: URL }, { ...base, body_json: twoB, payment_required: b64(two) }, NOW);
const ev3 = crit(c3, "challenge_header_body_consistent").evidence;
ok("conflict evidence names accepts[1].payTo", ev3.includes("accepts[1].payTo"));
ok("conflict evidence omits unchanged fields", !ev3.includes("accepts[0].amount") && !ev3.includes("x402Version"));

// P2-4: comparison rules
const cons = (h, b) => crit(readinessVerdict({ url: URL }, { ...base, body_json: b, payment_required: b64(h) }, NOW), "challenge_header_body_consistent").ok;
ok("numeric string equals number", cons({ ...challenge, accepts: [{ ...o1, amount: 10000 }] }, challenge) === true);
const sol = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
ok("Solana asset case differs -> inconsistent", cons({ ...challenge, accepts: [{ ...o1, asset: sol }] }, { ...challenge, accepts: [{ ...o1, asset: sol.toLowerCase() }] }) === false);
ok("Solana payTo case differs -> inconsistent", cons({ ...challenge, accepts: [{ ...o1, payTo: sol }] }, { ...challenge, accepts: [{ ...o1, payTo: sol.toLowerCase() }] }) === false);
ok("EVM asset case differs -> consistent", cons({ ...challenge, accepts: [{ ...o1, asset: o1.asset.toLowerCase() }] }, challenge) === true);
ok("extra.name differs -> inconsistent", cons({ ...challenge, accepts: [{ ...o1, extra: { name: "USD Coin", version: "2" } }] }, { ...challenge, accepts: [{ ...o1, extra: { name: "USDC", version: "2" } }] }) === false);
ok("extra.version differs -> inconsistent", cons({ ...challenge, accepts: [{ ...o1, extra: { name: "USD Coin", version: "2" } }] }, { ...challenge, accepts: [{ ...o1, extra: { name: "USD Coin", version: "1" } }] }) === false);
ok("maxTimeoutSeconds differs -> inconsistent", cons({ ...challenge, accepts: [{ ...o1, maxTimeoutSeconds: 60 }] }, challenge) === false);
ok("resource differs -> inconsistent", cons({ ...challenge, resource: { url: "https://a.example/x" } }, { ...challenge, resource: { url: "https://b.example/x" } }) === false);
const o2 = { ...o1, network: "eip155:56" };
ok("accepts order differs -> inconsistent (order matters)", cons({ ...challenge, accepts: [o1, o2] }, { ...challenge, accepts: [o2, o1] }) === false);

// P2-5: evidence capped and sanitised
const bigAmt = b64({ ...challenge, accepts: [{ ...o1, amount: "9".repeat(5000) }] });
const vb = readinessVerdict({ url: URL }, { ...base, body_json: agoreanBody, payment_required: bigAmt }, NOW);
ok("huge amount evidence capped", crit(vb, "amount_sane").evidence.length < 400);
const xss = b64({ ...challenge, x402Version: "<script>alert(1)<\/script>\u202e\u0007" });
const vx = readinessVerdict({ url: URL }, { ...base, body_json: agoreanBody, payment_required: xss }, NOW);
const allEv = JSON.stringify(vx);
ok("no raw <script> in verdict", !allEv.includes("<script>"));
ok("no bidi override in verdict", !allEv.includes("\\u202e"));
ok("huge verdict bounded", JSON.stringify(vb).length < 6000);

// P2-6: oversized header rejected and flagged, measured in bytes
const pad = "x".repeat(70000);
const over = b64({ ...challenge, pad });
const recOver = await fetchWall("https://example.com/buy/x", async () => new Response("{}", { status: 402, headers: { "content-type": "application/json", "payment-required": over } }));
ok("oversized header not stored", recOver.payment_required === null || recOver.payment_required === undefined);
ok("oversized header flagged", recOver.payment_required_overflow && recOver.payment_required_overflow.bytes === over.length);
const vOver = readinessVerdict({ url: URL }, { ...recOver, body_json: challenge }, NOW);
ok("oversized header fails header criterion", hv(vOver) && hv(vOver).ok === false && hv(vOver).evidence.includes("cap"));
ok("decoder rejects oversized direct input", decodePaymentRequiredHeader(over).ok === false);
const multi = "\u20ac".repeat(30000); // 90000 bytes, 30000 chars
ok("cap measured in bytes", decodePaymentRequiredHeader(multi).error.includes("cap"));

// P2-7: raw JSON keeps whitespace inside strings
const rawJson = JSON.stringify({ ...challenge, accepts: [{ ...o1, scheme: "up to" }] });
const dj = decodePaymentRequiredHeader(rawJson);
ok("raw JSON keeps inner spaces", dj.ok === true && dj.value.accepts[0].scheme === "up to");

console.log(`\nheader tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
