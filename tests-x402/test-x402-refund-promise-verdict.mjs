// Tests for x402-refund-promise-verdict (Sipi, 22 Dec 2026)
import { refundPromiseVerdict, refundPromiseVerdictTool, fetchDoc } from "../api/_lib/x402tools/x402-refund-promise-verdict.mjs";

let passed = 0, failed = 0;
function ok(name, cond) {
  if (cond) { passed++; } else { failed++; console.log("FAIL:", name); }
}

const URL_EP = "https://seller.com/api/x402/my-tool";
const PROMISE = "https://seller.com/.well-known/x402-refund-promise";

const goodDoc = {
  reachable: true, status: 200, final_url: PROMISE, content_type: "application/json",
  bytes: 700, reason: null,
  body_json: {
    version: "1.0",
    scope: "all-endpoints",
    refund_window_hours: 72,
    delivery_sla_hours: 24,
    contact: { email: "refunds@seller.com" },
    signature: "ed25519:aGVsbG8",
  },
};
const now = new Date().toISOString();
const v1 = refundPromiseVerdict({ url: URL_EP }, goodDoc, PROMISE);
ok("all-pass verdict", v1.verdict === "pass");
ok("all-pass score 100", v1.score === 100);
ok("all-pass confidence high", v1.confidence === "high");
ok("7 criteria all true", v1.criteria.filter((c) => c.ok === true).length === 7);
ok("promise_url echoed", v1.promise_url === PROMISE);
ok("headline pass shape", v1.headline.includes("pass") && v1.headline.includes("100/100"));

// 404: absence is verifiable -> fail, high confidence, score 0 on decided criteria
const missing = { ...goodDoc, reachable: false, status: 404, body_json: null, reason: "promise URL answered HTTP 404" };
const v2 = refundPromiseVerdict({ url: URL_EP }, missing, PROMISE);
ok("missing doc verdict fail", v2.verdict === "fail");
ok("missing doc confidence high", v2.confidence === "high");
ok("missing doc score 0", v2.score === 0);
ok("promise_published false", v2.criteria.find((c) => c.id === "promise_published").ok === false);
ok("other criteria not guessed", v2.criteria.filter((c) => c.ok === null).length === 6);

// published but incomplete: no refund window, no signature -> fail
const partial = { ...goodDoc, body_json: { version: "1.0", scope: "all-endpoints", contact: { url: "https://seller.com/claims" } } };
const v3 = refundPromiseVerdict({ url: URL_EP }, partial, PROMISE);
ok("incomplete verdict fail", v3.verdict === "fail");
ok("refund_window false", v3.criteria.find((c) => c.id === "refund_window_declared").ok === false);
ok("signature false", v3.criteria.find((c) => c.id === "signature_present").ok === false);
ok("dispute via url ok", v3.criteria.find((c) => c.id === "dispute_contact_present").ok === true);
ok("partial score < 100", v3.score > 0 && v3.score < 100);

// covered_endpoints matching by prefix
const prefixDoc = { ...goodDoc, body_json: { ...goodDoc.body_json, scope: undefined, covered_endpoints: ["https://seller.com/api/x402/"] } };
const v4 = refundPromiseVerdict({ url: URL_EP }, prefixDoc, PROMISE);
ok("covered_endpoints prefix match", v4.criteria.find((c) => c.id === "endpoint_in_scope").ok === true);
const missDoc = { ...goodDoc, body_json: { ...goodDoc.body_json, scope: undefined, covered_endpoints: ["https://other.com/api/"] } };
const v5 = refundPromiseVerdict({ url: URL_EP }, missDoc, PROMISE);
ok("covered_endpoints no match", v5.criteria.find((c) => c.id === "endpoint_in_scope").ok === false);

// insane windows fail the sane band
const badWin = { ...goodDoc, body_json: { ...goodDoc.body_json, refund_window_hours: 5000 } };
const v6 = refundPromiseVerdict({ url: URL_EP }, badWin, PROMISE);
ok("window >720h fails", v6.criteria.find((c) => c.id === "refund_window_declared").ok === false);
ok("insane window still fail verdict", v6.verdict === "fail");

// network failure: unverifiable, never guessed
const netFail = { ...goodDoc, reachable: false, status: null, body_json: null, reason: "fetch failed: getaddrinfo ENOTFOUND seller.invalid" };
const v7 = refundPromiseVerdict({ url: URL_EP }, netFail, PROMISE);
ok("network fail unverifiable", v7.verdict === "unverifiable");
ok("network fail low confidence", v7.confidence === "low");
ok("network fail headline honest", v7.headline.includes("unverifiable"));

// validate()
ok("missing url rejected", !refundPromiseVerdictTool.validate({}).ok);
ok("http url rejected", !refundPromiseVerdictTool.validate({ url: "http://seller.com/x" }).ok);
ok("valid url", refundPromiseVerdictTool.validate({ url: URL_EP }).ok === true);
const val = refundPromiseVerdictTool.validate({ url: URL_EP });
ok("well-known path derived", val.value.promise_url === PROMISE);
ok("promise_url override", refundPromiseVerdictTool.validate({ url: URL_EP, promise_url: "https://seller.com/promise.json" }).value.promise_url === "https://seller.com/promise.json");
ok("bad promise_url rejected", !refundPromiseVerdictTool.validate({ url: URL_EP, promise_url: "ftp://x" }).ok);

// outputExample consistency with schema
const ex = refundPromiseVerdictTool.outputExample;
ok("example verdict pass", ex.verdict === "pass");
ok("example 7 criteria", ex.criteria.length === 7);
ok("slug matches", refundPromiseVerdictTool.slug === "x402-refund-promise-verdict");
ok("price label", refundPromiseVerdictTool.priceLabel === "0.10");
ok("description mentions well-known path", refundPromiseVerdictTool.description.includes("/.well-known/x402-refund-promise"));
ok("required params", refundPromiseVerdictTool.required.includes("url"));

// fetchDoc: non-throwing on an unreachable host
const bad = await fetchDoc("https://seller.invalid-for-tests-8f3d/.well-known/x402-refund-promise");
ok("fetchDoc never throws", bad.reachable === false && typeof bad.reason === "string");

console.log(`PASS: ${passed} FAIL: ${failed}`);
if (failed > 0) process.exit(1);
