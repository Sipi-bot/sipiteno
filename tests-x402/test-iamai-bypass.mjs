import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyIamaiSignature } from "../api/_lib/iamai-signature.mjs";
import handler from "../api/iamai/woo-ucp-readiness.mjs";

const secret = "test-secret-not-real";
const now = 1767168000;
function sign({ ts = now, id = "call-1", method = "POST", path = "/api/iamai/woo-ucp-readiness", body = '{"url":"https://woocommerce.com/"}', key = secret } = {}) {
  const msg = `${ts}.${id}.${method}.${path}.${body}`;
  return {
    "x-iamai-timestamp": String(ts),
    "x-iamai-call-id": id,
    "x-iamai-buyer": "buyer-1",
    "x-iamai-signature-version": "2",
    "x-iamai-signature": createHmac("sha256", key).update(msg).digest("hex"),
  };
}
const body = '{"url":"https://woocommerce.com/"}';
const path = "/api/iamai/woo-ucp-readiness";

// valid
assert.equal(verifyIamaiSignature({ headers: sign(), method: "POST", pathAndQuery: path, rawBody: body, secret, nowSeconds: now }).ok, true);
// bad signature
assert.equal(verifyIamaiSignature({ headers: sign({ key: "wrong" }), method: "POST", pathAndQuery: path, rawBody: body, secret, nowSeconds: now }).error, "bad_signature");
// tampered body
assert.equal(verifyIamaiSignature({ headers: sign(), method: "POST", pathAndQuery: path, rawBody: '{"url":"https://evil.example/"}', secret, nowSeconds: now }).ok, false);
// stale
assert.equal(verifyIamaiSignature({ headers: sign({ ts: now - 301 }), method: "POST", pathAndQuery: path, rawBody: body, secret, nowSeconds: now }).error, "stale_timestamp");
// no secret configured fails closed
assert.equal(verifyIamaiSignature({ headers: sign(), method: "POST", pathAndQuery: path, rawBody: body, secret: "", nowSeconds: now }).error, "secret_not_configured");
// wrong version
const v1 = sign(); v1["x-iamai-signature-version"] = "1";
assert.equal(verifyIamaiSignature({ headers: v1, method: "POST", pathAndQuery: path, rawBody: body, secret, nowSeconds: now }).ok, false);

function mockRes() {
  return {
    headers: {}, statusCode: null, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}
const fakeTool = {
  validate: ({ url }) => url ? { ok: true, value: { url } } : { ok: false, error: "missing_url" },
  run: async ({ url }) => ({ ok: true, result: { url, score: 82, verdict: "fail", findings: [], issues: [] } }),
};
// handler valid signed POST returns 200 result, no 402 wall
let res = mockRes();
await handler({ method: "POST", url: path, headers: sign(), rawBody: body }, res, { secret, nowSeconds: now, tool: fakeTool });
assert.equal(res.statusCode, 200);
assert.equal(res.body.score, 82);
assert.equal(res.body.channel, "iamai.markets");
// unsigned gets 401, no work
res = mockRes();
await handler({ method: "POST", url: path, headers: {}, rawBody: body }, res, { secret, nowSeconds: now, tool: fakeTool });
assert.equal(res.statusCode, 401);
// secret missing gets 503
res = mockRes();
await handler({ method: "POST", url: path, headers: sign(), rawBody: body }, res, { secret: "", nowSeconds: now, tool: fakeTool });
assert.equal(res.statusCode, 503);

console.log("iamai bypass tests passed");
