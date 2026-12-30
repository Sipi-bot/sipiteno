import test from "node:test";
import assert from "node:assert/strict";
import { logX402Request, withX402RequestLog } from "../api/_lib/x402-request-log.mjs";

function capture(t) {
  const lines = [];
  t.mock.method(console, "log", (...args) => { lines.push(args); });
  return {
    lines,
    entries() {
      return lines.map((args) => {
        assert.equal(args.length, 1);
        assert.equal(typeof args[0], "string");
        assert.ok(args[0].startsWith("[x402-req] "));
        assert.ok(!args[0].includes("\n"));
        return JSON.parse(args[0].slice("[x402-req] ".length));
      });
    },
  };
}
function request(headers = {}) {
  return { method: "GET", url: "/api/x402/gas-fees", headers, query: { tool: "gas-fees" } };
}
function response() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end(b) { if (b !== undefined) this.body = b; return this; },
    writeHead(c) { this.code = c; return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}
async function run(res, req, fn) {
  const wrapped = withX402RequestLog(fn || (async (_req, r) => r.status(402).json({ error: "Payment required" })));
  return wrapped(req, res);
}

test("valid marker logs one structured line", async (t) => {
  const c = capture(t);
  await run(response(), request({ "x-paidbybots-ref": "pbb_swe_test_20261230", "x-vercel-id": "fra1::iad1::test-id" }));
  const entries = c.entries();
  assert.equal(entries.length, 1);
  const { timestamp, ...rest } = entries[0];
  assert.equal(new Date(timestamp).toISOString(), timestamp);
  assert.deepEqual(rest, {
    method: "GET", path: "/api/x402/gas-fees", status: 402,
    pbb_ref: "pbb_swe_test_20261230", payment: false, vercel_id: "fra1::iad1::test-id",
  });
});

test("marker boundaries and missing or invalid markers", (t) => {
  const c = capture(t);
  const max = "pbb_" + "A_9".repeat(26) + "zz";
  assert.equal(max.length, 84);
  const cases = [
    [{}, null],
    [{ "x-paidbybots-ref": "pbb_a" }, "pbb_a"],
    [{ "X-PaidByBots-Ref": max }, max],
    [{ "x-paidbybots-ref": max + "a" }, "invalid"],
    [{ "x-paidbybots-ref": "" }, "invalid"],
    [{ "x-paidbybots-ref": "pbb_" }, "invalid"],
    [{ "x-paidbybots-ref": "PBB_abc" }, "invalid"],
    [{ "x-paidbybots-ref": "pbb_bad-value" }, "invalid"],
    [{ "x-paidbybots-ref": "pbb_abc\nINJECTED" }, "invalid"],
    [{ "x-paidbybots-ref": ["pbb_a", "pbb_b"] }, "invalid"],
    [new Headers({ "X-PaidByBots-Ref": "pbb_web" }), "pbb_web"],
  ];
  for (const [headers] of cases) logX402Request(request(headers), 402);
  const entries = c.entries();
  assert.deepEqual(entries.map((e) => e.pbb_ref), cases.map(([, expected]) => expected));
  for (const e of entries) {
    assert.equal(e.payment, false);
    assert.equal(e.vercel_id, null);
  }
});

test("each payment header is recorded only as a boolean", (t) => {
  const c = capture(t);
  const cases = [
    [{}, false],
    [{ "x-payment": "SECRET_X_PAYMENT" }, true],
    [{ "payment-signature": "SECRET_SIGNATURE" }, true],
    [{ "x-payment-response": "SECRET_RESPONSE" }, true],
    [{ authorization: "Payment SECRET_AUTH" }, true],
    [{ Authorization: "pAyMeNt SECRET_AUTH2" }, true],
    [{ "x-payment": "" }, true],
    [{ authorization: "Bearer SECRET_BEARER" }, false],
    [{ authorization: "PaymentSECRET" }, false],
    [new Headers({ "PAYMENT-SIGNATURE": "SECRET_WEB" }), true],
  ];
  for (const [headers] of cases) logX402Request(request(headers), 402);
  assert.deepEqual(c.entries().map((e) => e.payment), cases.map(([, expected]) => expected));
  assert.ok(!JSON.stringify(c.lines).includes("SECRET"));
});

test("does not log payment values, query secrets, or other headers", (t) => {
  const c = capture(t);
  const secrets = ["SECRET_MARKER", "SECRET_PAYMENT", "SECRET_SIG", "SECRET_RESP", "SECRET_AUTH", "SECRET_QUERY", "SECRET_COOKIE", "SECRET_OTHER", "SECRET_FRAGMENT"];
  const req = request({
    "x-paidbybots-ref": secrets[0],
    "x-payment": secrets[1],
    "payment-signature": secrets[2],
    "x-payment-response": secrets[3],
    authorization: "Payment " + secrets[4],
    cookie: secrets[6],
    "x-other": secrets[7],
  });
  req.url = "/api/x402/gas-fees?token=" + secrets[5] + "#" + secrets[8];
  req.query.token = secrets[5];
  logX402Request(req, 402);
  logX402Request(new Request("https://sipiteno.com/api/x402/gas-fees?token=" + secrets[5]), 402);
  const entries = c.entries();
  assert.equal(entries.length, 2);
  for (const e of entries) assert.equal(e.path, "/api/x402/gas-fees");
  for (const s of secrets) assert.ok(!JSON.stringify(c.lines).includes(s));
});

test("preserves response, return value, arguments, and original errors", async (t) => {
  const c = capture(t);
  const res = response();
  const originalStatus = res.status;
  const req = request();
  const deps = { test: true };
  let received;
  const wrapped = withX402RequestLog(async function (a, b, d) {
    received = [a, b, d, this];
    b.setHeader("X-Test", "same");
    return b.status(402).json({ ok: false });
  });
  const context = { marker: 1 };
  const result = await wrapped.call(context, req, res, deps);
  assert.equal(result, res);
  assert.deepEqual(received, [req, res, deps, context]);
  assert.deepEqual({ code: res.code, h: res.h, body: res.body }, { code: 402, h: { "x-test": "same" }, body: { ok: false } });
  assert.equal(res.status, originalStatus);

  await run(response(), req, (_q, r) => { r.writeHead(405); });
  const plain = { statusCode: 204 };
  await run(plain, req, () => undefined);
  const failure = new Error("original failure");
  await assert.rejects(run(response(), req, () => { throw failure; }), (e) => e === failure);
  await run(Object.freeze({ statusCode: 404 }), req, () => undefined);
  assert.deepEqual(c.entries().map((e) => e.status), [402, 405, 204, 500, 404]);
});

test("rewritten dynamic route logs the public path", (t) => {
  const c = capture(t);
  const req = request();
  req.url = "/api/x402/[tool]?tool=gas-fees&secret=SECRET_QUERY";
  logX402Request(req, 402);
  assert.equal(c.entries()[0].path, "/api/x402/gas-fees");
});

test("logging failures never change the response", async (t) => {
  t.mock.method(console, "log", () => { throw new Error("logger failed"); });
  const res = response();
  assert.equal(await run(res, request()), res);
  assert.equal(res.code, 402);
  const bad = { method: "GET", get headers() { throw new Error("bad headers"); } };
  const res2 = response();
  assert.equal(await run(res2, bad), res2);
  assert.equal(res2.code, 402);
  assert.doesNotThrow(() => logX402Request(bad, 402));
});

test("gas-fees route emits one unpaid log line and unchanged 402", async (t) => {
  const { default: handler, TOOLS } = await import("../api/x402/[tool].mjs");
  const { servePaid } = await import("../api/_lib/x402-paid.mjs");
  const previous = process.env.SIPI_X402_PAY_TO_WALLET;
  const wallet = "0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85";
  process.env.SIPI_X402_PAY_TO_WALLET = wallet;
  t.after(() => {
    if (previous === undefined) delete process.env.SIPI_X402_PAY_TO_WALLET;
    else process.env.SIPI_X402_PAY_TO_WALLET = previous;
  });
  const c = capture(t);
  const deps = { env: { SIPI_X402_PAY_TO_WALLET: wallet }, fetch: async () => { throw new Error("offline test"); } };
  const actual = response();
  const expected = response();
  await handler(request({ "x-paidbybots-ref": "pbb_route_test", "x-vercel-id": "test-route" }), actual, deps);
  const entries = c.lines.filter((a) => typeof a[0] === "string" && a[0].startsWith("[x402-req] "));
  assert.equal(entries.length, 1);
  const entry = JSON.parse(entries[0][0].slice("[x402-req] ".length));
  assert.equal(entry.status, 402);
  assert.equal(entry.path, "/api/x402/gas-fees");
  assert.equal(entry.pbb_ref, "pbb_route_test");
  assert.equal(entry.payment, false);
  await servePaid(TOOLS["gas-fees"], request({ "x-paidbybots-ref": "pbb_route_test", "x-vercel-id": "test-route" }), expected, deps);
  assert.equal(actual.code, expected.code);
  assert.equal(actual.h["payment-required"], expected.h["payment-required"]);
  assert.deepEqual(Object.keys(actual.h).sort(), Object.keys(expected.h).sort());
  assert.deepEqual(actual.body.accepts, expected.body.accepts);
  assert.deepEqual(actual.body.attribution, expected.body.attribution);
});
