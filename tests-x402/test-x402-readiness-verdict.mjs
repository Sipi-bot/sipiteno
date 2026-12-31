// tests-x402/test-x402-readiness-verdict.mjs — offline checks for x402-readiness-verdict
import { readinessVerdict, readinessVerdictTool, fetchWall } from "../api/_lib/x402tools/x402-readiness-verdict.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

const NOW = Date.parse("2026-12-20T10:00:00.000Z");
const URL = "https://seller.com/api/x402/my-tool";
const PREVIEW_URL = "https://seller.com/api/x402/my-tool-preview";

// tool shape
ok("slug", readinessVerdictTool.slug === "x402-readiness-verdict");
ok("path", readinessVerdictTool.path === "/api/x402/x402-readiness-verdict");
ok("priceAtomic 0.10", readinessVerdictTool.priceAtomic === 100000);
ok("priceLabel", readinessVerdictTool.priceLabel === "0.10");
ok("description <= 500", readinessVerdictTool.description.length <= 500);
ok("description has slug + price", readinessVerdictTool.description.includes("x402-readiness-verdict") && readinessVerdictTool.description.includes("$0.25"));
ok("method GET", (readinessVerdictTool.method || "GET") === "GET");
ok("no formal-verification claim", !readinessVerdictTool.description.toLowerCase().includes("formal verification"));

// validate
ok("missing url", readinessVerdictTool.validate({}).ok === false);
ok("http not https", readinessVerdictTool.validate({ url: "http://seller.com/x" }).ok === false);
ok("garbage url", readinessVerdictTool.validate({ url: "not a url" }).ok === false);
ok("valid url", readinessVerdictTool.validate({ url: "https://seller.com/api/x402/my-tool" }).ok === true);
ok("preview url accepted", readinessVerdictTool.validate({ url: PREVIEW_URL }).ok === true);
ok("url trimmed", readinessVerdictTool.validate({ url: "  https://seller.com/x  " }).ok === true && readinessVerdictTool.validate({ url: "  https://seller.com/x  " }).value.url === "https://seller.com/x");

// a fully correct 402 wall record
const goodWall = {
  url: URL, reachable: true, status: 402, final_url: URL, content_type: "application/json",
  bytes: 900, www_authenticate_count: 1,
  www_authenticate: 'Payment id="abc", realm="seller.com", method="tempo", intent="charge", request="e30=", expires="2026-12-20T10:05:00.000Z", opaque="e30="',
  body_text: "json", body_json: {
    x402Version: 2, error: "Payment required",
    accepts: [{ scheme: "exact", network: "eip155:8453", amount: "100000", asset: "0xabc", payTo: "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85", maxTimeoutSeconds: 60 }],
  },
  payment_required: undefined,
  access_control_allow_origin: "*",
  reason: null,
};
const v1 = readinessVerdict({ url: URL }, goodWall, NOW);
ok("all-pass verdict", v1.verdict === "pass");
ok("all-pass score 100", v1.score === 100);
ok("all-pass confidence high", v1.confidence === "high");
ok("8 criteria decided", v1.criteria.filter((c) => c.ok === true).length === 8);
ok("headline shape", v1.headline.includes("pass") && v1.headline.includes("100/100"));

// browser-agent readiness: no PAYMENT-REQUIRED header but body challenge readable -> still ok
const v1b = readinessVerdict({ url: URL }, { ...goodWall, payment_required: undefined }, NOW);
ok("price readable via body only", v1b.criteria.find((c) => c.id === "payment_price_readable").ok === true);
ok("body-only evidence honest", v1b.criteria.find((c) => c.id === "payment_price_readable").evidence.includes("header absent"));
// no header AND no readable challenge (non-JSON body) -> fails
const v1c = readinessVerdict({ url: URL }, { ...goodWall, payment_required: undefined, content_type: "text/html", body_text: "<html>pay</html>", body_json: null }, NOW);
ok("price unreadable fails", v1c.criteria.find((c) => c.id === "payment_price_readable").ok === false);
// no CORS on the 402 -> fails (the 21 Dec sweep's biggest leak)
const v1d = readinessVerdict({ url: URL }, { ...goodWall, access_control_allow_origin: undefined }, NOW);
ok("missing ACAO fails cors criterion", v1d.criteria.find((c) => c.id === "cors_challenge_readable").ok === false);
ok("missing ACAO blocks pass", v1d.verdict === "fail");
// non-402: browser-agent criteria are not applicable (not pushed)
const v1e = readinessVerdict({ url: URL }, { ...goodWall, status: 200, www_authenticate_count: 0, www_authenticate: null, body_json: { ok: true }, body_text: '{"ok":true}' }, NOW);
ok("non-402 no browser criteria", !v1e.criteria.some((c) => c.id === "payment_price_readable" || c.id === "cors_challenge_readable"));
ok("non-402 score 0", v1e.score === 0);

// wrong version
const v2 = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, x402Version: 1 } }, NOW);
ok("bad version fails", v2.verdict === "fail" && v2.criteria.find((c) => c.id === "x402_version_2").ok === false);

// missing version entirely
const v2b = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json } && { error: "Payment required", accepts: goodWall.body_json.accepts } }, NOW);
ok("missing version fails", v2b.criteria.find((c) => c.id === "x402_version_2").ok === false && v2b.criteria.find((c) => c.id === "x402_version_2").evidence.includes("x402Version=undefined"));

// amount outside band = flagged but reported
const v3 = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, accepts: [{ ...goodWall.body_json.accepts[0], amount: "5000000" }] } }, NOW);
ok("amount over band fails criterion", v3.criteria.find((c) => c.id === "amount_sane").ok === false);
ok("amount over band still reported", v3.criteria.find((c) => c.id === "amount_sane").evidence.includes("5000000"));
ok("amount over band note flags", v3.criteria.find((c) => c.id === "amount_sane").note.includes("flagged"));

const v3b = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, accepts: [{ ...goodWall.body_json.accepts[0], amount: "100" }] } }, NOW);
ok("amount under band fails", v3b.criteria.find((c) => c.id === "amount_sane").ok === false);

const v3c = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, accepts: [{ ...goodWall.body_json.accepts[0], amount: 5000 }] } }, NOW);
ok("amount at band floor passes", v3c.criteria.find((c) => c.id === "amount_sane").ok === true);
const v3d = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, accepts: [{ ...goodWall.body_json.accepts[0], amount: 1000000 }] } }, NOW);
ok("amount at band ceiling passes", v3d.criteria.find((c) => c.id === "amount_sane").ok === true);

// amount not integer
const v3e = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, accepts: [{ ...goodWall.body_json.accepts[0], amount: "0.05" }] } }, NOW);
ok("non-integer amount fails", v3e.criteria.find((c) => c.id === "amount_sane").ok === false);

// payTo broken
const v4 = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, accepts: [{ ...goodWall.body_json.accepts[0], payTo: "0x1234" }] } }, NOW);
ok("bad payTo fails", v4.criteria.find((c) => c.id === "pay_to_address").ok === false);
const v4b = readinessVerdict({ url: URL }, { ...goodWall, body_json: { ...goodWall.body_json, accepts: [{ amount: "50000" }] } }, NOW);
ok("missing payTo fails", v4b.criteria.find((c) => c.id === "pay_to_address").ok === false);

// two WWW-Authenticate headers
const v5 = readinessVerdict({ url: URL }, { ...goodWall, www_authenticate_count: 2 }, NOW);
ok("duplicate WA fails", v5.criteria.find((c) => c.id === "www_authenticate_single_tempo").ok === false);
// zero headers
const v5b = readinessVerdict({ url: URL }, { ...goodWall, www_authenticate_count: 0, www_authenticate: null }, NOW);
ok("missing WA fails", v5b.criteria.find((c) => c.id === "www_authenticate_single_tempo").ok === false);
// one header but not tempo
const v5c = readinessVerdict({ url: URL }, { ...goodWall, www_authenticate: 'Payment id="abc", method="exact"' }, NOW);
ok("non-tempo WA fails", v5c.criteria.find((c) => c.id === "www_authenticate_single_tempo").ok === false);

// 402 with non-JSON body: shape criteria unverifiable, never guessed
const v6 = readinessVerdict({ url: URL }, { ...goodWall, content_type: "text/html", body_text: "<html>pay me</html>", body_json: null }, NOW);
ok("non-json 402 is unverifiable criteria", v6.criteria.filter((c) => c.ok === null).length === 4);
ok("non-json 402 fails overall (undecided blocks pass)", v6.verdict === "fail");
ok("non-json 402 confidence medium", v6.confidence === "medium");
ok("non-json 402 note mentions unverifiable", v6.notes.includes("unverifiable"));
ok("non-json 402 evidence honest", v6.criteria.find((c) => c.id === "x402_version_2").evidence.includes("not valid JSON"));

// bare GET not 402 (e.g. 200 on a non-preview url): main criterion fails, shape criteria not applicable
const v7 = readinessVerdict({ url: URL }, { ...goodWall, status: 200, www_authenticate_count: 0, www_authenticate: null, body_json: { ok: true }, body_text: '{"ok":true}' }, NOW);
ok("non-402 fails status criterion", v7.criteria.find((c) => c.id === "http_status_402").ok === false);
ok("non-402 verdict fail score 0", v7.verdict === "fail" && v7.score === 0);
ok("non-402 shape criteria not checked", !v7.criteria.some((c) => c.id === "x402_version_2"));
ok("non-402 note explains", v7.notes.includes("not a 402 challenge"));

// preview discipline: good preview
const goodPreview = {
  url: PREVIEW_URL, reachable: true, status: 200, final_url: PREVIEW_URL, content_type: "application/json",
  bytes: 300, www_authenticate_count: 0, www_authenticate: null, body_text: "{}",
  body_json: { preview: true, charged: false, would_charge: true, result: { _note: "truncated" } }, reason: null,
};
const v8 = readinessVerdict({ url: PREVIEW_URL }, goodPreview, NOW);
ok("good preview passes", v8.verdict === "pass" && v8.confidence === "medium");
ok("preview_checked true", v8.preview_checked === true);
// preview answering 402 instead of 200
const v9 = readinessVerdict({ url: PREVIEW_URL }, { ...goodPreview, status: 402, body_json: { x402Version: 2, accepts: [] } }, NOW);
ok("preview 402 fails", v9.verdict === "fail" && v9.criteria[0].id === "preview_discipline");
// preview 200 but charged true
const v10 = readinessVerdict({ url: PREVIEW_URL }, { ...goodPreview, body_json: { charged: true, would_charge: false } }, NOW);
ok("preview charging fails", v10.verdict === "fail");
// preview 200 missing would_charge
const v10b = readinessVerdict({ url: PREVIEW_URL }, { ...goodPreview, body_json: { charged: false } }, NOW);
ok("preview missing would_charge fails", v10b.verdict === "fail" && v10b.criteria[0].evidence.includes("absent"));

// honesty test: unreachable url -> unverifiable / low confidence
const unreachable = { url: "https://no-such-host-3f9a2b.example/api/x402/thing", reachable: false, status: null, final_url: null, content_type: null, bytes: 0, www_authenticate_count: 0, www_authenticate: null, body_text: "", body_json: null, reason: "dns_failed" };
const v11 = readinessVerdict({ url: unreachable.url }, unreachable, NOW);
ok("unreachable verdict unverifiable", v11.verdict === "unverifiable");
ok("unreachable confidence low", v11.confidence === "low");
ok("unreachable score 0", v11.score === 0);
ok("unreachable claims nothing", v11.notes.includes("no criterion was checked"));
ok("unreachable single null criterion", v11.criteria.length === 1 && v11.criteria[0].ok === null);
ok("unreachable evidence carries reason", v11.criteria[0].evidence.includes("dns_failed"));

// SSRF block also lands in unverifiable, never guessed
const blocked = { ...unreachable, reason: "url_blocked_by_ssrf_guard" };
const v12 = readinessVerdict({ url: blocked.url }, blocked, NOW);
ok("ssrf-blocked unverifiable", v12.verdict === "unverifiable" && v12.confidence === "low" && v12.criteria[0].evidence.includes("ssrf"));

// end-to-end through run(): unreachable host stays honest
const run1 = await readinessVerdictTool.run({ url: "https://no-such-host-3f9a2b.example/api/x402/thing" }, { fetch: globalThis.fetch });
ok("run ok:true (verdict is the answer)", run1.ok === true);
ok("run unverifiable/low", run1.result.verdict === "unverifiable" && run1.result.confidence === "low");
ok("run has method_note", run1.result.method_note.includes("never guessed"));


// HEADER-ONLY WALLS (upgrade 30 Dec 2026, requested by repeat buyer Agorean):
// 402 with a non-JSON body whose challenge lives in the PAYMENT-REQUIRED
// header (base64 JSON) must be scored on its real terms, not unverifiable.
import { decodePaymentRequiredHeader } from "../api/_lib/x402tools/x402-readiness-verdict.mjs";

const CH = { x402Version: 2, accepts: [{ scheme: "exact", network: "eip155:8453", amount: "10000", asset: "0xUSDC", payTo: "0xE781000000000000000000000000000000000cdf", maxTimeoutSeconds: 300 }] };
const b64 = (o) => Buffer.from(JSON.stringify(o), "utf8").toString("base64");
const b64url = (o) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");

// decode unit: plain base64
ok("decode plain base64", decodePaymentRequiredHeader(b64(CH))["ok"] === true && JSON.stringify(decodePaymentRequiredHeader(b64(CH))["value"]) === JSON.stringify(CH));
// decode unit: base64url
ok("decode base64url", decodePaymentRequiredHeader(b64url(CH))["ok"] === true && JSON.stringify(decodePaymentRequiredHeader(b64url(CH))["value"]) === JSON.stringify(CH));
// decode unit: comma-joined blobs - first decodable wins
ok("decode comma-joined rejected", decodePaymentRequiredHeader("!!," + b64(CH))["ok"] === false && decodePaymentRequiredHeader("!!," + b64(CH))["value"] === null);
// decode unit: raw JSON fallback (legacy seller)
ok("decode raw JSON fallback", decodePaymentRequiredHeader(JSON.stringify(CH))["ok"] === true && JSON.stringify(decodePaymentRequiredHeader(JSON.stringify(CH))["value"]) === JSON.stringify(CH));
// decode unit: garbage -> null, never guesses
ok("decode garbage not ok", decodePaymentRequiredHeader("not-a-challenge")["ok"] === false && decodePaymentRequiredHeader("not-a-challenge")["value"] === null);
ok("decode empty not ok", decodePaymentRequiredHeader("")["ok"] === false && decodePaymentRequiredHeader("")["value"] === null);

const headerWall = {
  url: URL, reachable: true, status: 402, final_url: URL, content_type: "text/html",
  bytes: 120, www_authenticate_count: 1,
  www_authenticate: 'Payment id="abc", realm="seller.com", method="tempo", intent="charge", request="e30=", expires="2026-12-20T10:05:00.000Z", opaque="e30="',
  body_text: "<html>pay</html>", body_json: null,
  payment_required: b64(CH),
  access_control_allow_origin: "*",
  reason: null,
};
const vHdr = readinessVerdict({ url: URL }, headerWall, NOW);
ok("header-only wall passes", vHdr.verdict === "pass");
ok("header-only score 100", vHdr.score === 100);
ok("header x402_version_2 ok", vHdr.criteria.find((c) => c.id === "x402_version_2").ok === true);
ok("header amount_sane ok (10000 micro = $0.01)", vHdr.criteria.find((c) => c.id === "amount_sane").ok === true);
ok("header pay_to ok", vHdr.criteria.find((c) => c.id === "pay_to_address").ok === true);
ok("header challenge criterion notes source", vHdr.criteria.find((c) => c.id === "challenge_body_json").evidence.includes("PAYMENT-REQUIRED header decodes"));
ok("header price readable evidence", vHdr.criteria.find((c) => c.id === "payment_price_readable").ok === true && vHdr.criteria.find((c) => c.id === "payment_price_readable").evidence.includes("PAYMENT-REQUIRED header present"));
ok("header note in notes", vHdr.criteria.find((c) => c.id === "challenge_body_json").evidence.includes("PAYMENT-REQUIRED header decodes"));

// header present but NOT decodable + body not JSON -> still unverifiable, honest evidence
const vBad = readinessVerdict({ url: URL }, { ...headerWall, payment_required: "opaque-blob-not-base64-json" }, NOW);
ok("non-decodable header stays ok:null", vBad.criteria.find((c) => c.id === "x402_version_2").ok === null);
ok("non-decodable header verdict unverifiable-ish fail with undecided", vBad.verdict === "fail" && vBad.criteria.some((c) => c.ok === null));
ok("non-decodable evidence mentions body", vBad.criteria.find((c) => c.id === "x402_version_2").evidence.includes("body is not valid JSON"));
// body wins over header when both readable (body challenge preferred)
const vBodyPref = readinessVerdict({ url: URL }, goodWall, NOW);
ok("body challenge preferred over header", vBodyPref.criteria.find((c) => c.id === "challenge_body_json").evidence.includes("body parses as JSON"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
