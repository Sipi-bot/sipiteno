import test from "node:test";
import assert from "node:assert/strict";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
const { default: handler } = await import("../api/x402/[tool].mjs");
const SLUG = "x402-readiness-verdict";

async function request(env) {
  return async (slug, suffix, method = "GET", query = {}, body = undefined) => {
    const res = {
      code: 0,
      headers: {},
      body: undefined,
      status(code) { this.code = code; return this; },
      json(value) { this.body = value; return this; },
      send(value) { this.body = value; return this; },
      end(value) { if (value !== undefined) this.body = value; return this; },
      writeHead(code, headers = {}) {
        this.code = code;
        for (const [key, value] of Object.entries(headers)) this.setHeader(key, value);
        return this;
      },
      setHeader(key, value) { this.headers[String(key).toLowerCase()] = value; },
      getHeader(key) { return this.headers[String(key).toLowerCase()]; },
      on() { return this; },
      once() { return this; },
    };
    const params = new URLSearchParams(query);
    const qs = params.toString();
    await handler(
      { method, headers: { host: "sipiteno.com" }, query: { tool: slug + suffix, ...query }, body, url: "/api/x402/" + slug + suffix + (qs ? "?" + qs : "") },
      res,
      {
        env,
        fetch: async () => { throw new Error("network disabled in unpaid response test"); },
      },
    );
    return res;
  };
}

function serialized(res) {
  let text = JSON.stringify({ body: res.body, headers: res.headers });
  const paymentRequired = res.headers["payment-required"];
  if (paymentRequired) text += Buffer.from(paymentRequired, "base64").toString("utf8");
  return decodeURIComponentSafe(text).toLowerCase();
}

function decodeURIComponentSafe(text) {
  return text.replace(/(?:%[0-9a-fA-F]{2})+/g, (part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
}

for (const configured of [true, false]) {
  test("unpaid readiness-verdict responses omit the old wallet (" + (configured ? "configured" : "missing configuration") + ")", async (t) => {
    t.mock.method(console, "log", () => {});
    if (configured) process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;
    else delete process.env.SIPI_X402_PAY_TO_WALLET;
    const env = configured ? { SIPI_X402_PAY_TO_WALLET: PAYTO } : {};
    const call = await request(env);
    const cases = [
      ["", "GET", {}],
      ["", "GET", { url: "https://sipiteno.com/api/x402/gas-fees" }],
      ["", "GET", { url: "https://example.com/", rail: "xrpl" }],
      ["", "GET", { url: "invalid" }],
      ["", "POST", { url: "https://example.com/" }],
      ["", "HEAD", { url: "https://example.com/" }],
      ["", "OPTIONS", {}],
    ];
    for (const [suffix, method, query] of cases) {
      const res = await call(SLUG, suffix, method, query);
      assert.ok(res.code >= 200, method + " " + JSON.stringify(query) + " returned a response");
      assert.equal(serialized(res).includes("e30f"), false, method + " " + JSON.stringify(query));
      if (method === "GET" && query.url !== "invalid") {
        if (configured) {
          assert.equal(res.code, 402);
          assert.ok(Array.isArray(res.body.accepts) && res.body.accepts.length > 0);
          assert.equal(res.body.accepts[0].payTo.toLowerCase(), PAYTO.toLowerCase());
          assert.equal(String(res.body.accepts[0].amount), "100000");
        }
      }
    }
  });
}
