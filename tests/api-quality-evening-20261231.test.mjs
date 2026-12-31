import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tokenRangeTool } from "../api/_lib/x402tools/x402-token-range.mjs";
import { priceRankTool } from "../api/_lib/x402tools/x402-price-rank.mjs";
import { marketPulseTool } from "../api/_lib/x402tools/x402-market-pulse.mjs";
import { bundleVendorOnboardingTool } from "../api/_lib/x402tools/bundle-vendor-onboarding.mjs";
import { bundleX402SellerAuditTool } from "../api/_lib/x402tools/bundle-x402-seller-audit.mjs";
import { readinessVerdict } from "../api/_lib/x402tools/x402-readiness-verdict.mjs";
import storeCheckHandler from "../api/x402-store-check.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makeMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  return {
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; },
    getHeader(k) { return headers[String(k).toLowerCase()]; },
    status(c) { statusCode = c; return this; },
    json(b) { body = b; return this; },
    end() { return this; },
    get _status() { return statusCode; },
    get _body() { return body; },
    get _headers() { return headers; },
  };
}

test("x402-token-range fails closed (ok:false) on upstream HTTP error, empty history, and network throw", async () => {
  const v = tokenRangeTool.validate({ token: "coingecko:ethereum", days: "30" });
  assert.equal(v.ok, true);

  const r500 = await tokenRangeTool.run(v.value, { fetch: async () => new Response("err", { status: 503 }) });
  assert.equal(r500.ok, false);
  assert.equal(r500.status, 502);

  const rEmpty = await tokenRangeTool.run(v.value, { fetch: async () => new Response(JSON.stringify({ coins: {} }), { status: 200 }) });
  assert.equal(rEmpty.ok, false);
  assert.equal(rEmpty.status, 404);

  const rThrow = await tokenRangeTool.run(v.value, { fetch: async () => { throw new Error("timeout"); } });
  assert.equal(rThrow.ok, false);
  assert.equal(rThrow.status, 502);
});

test("x402-price-rank and x402-market-pulse fail closed when upstream catalog is unavailable", async () => {
  const badFetch = async () => new Response("down", { status: 503 });

  const prVal = priceRankTool.validate({ category: "data.defi", price: "0.01" });
  assert.equal(prVal.ok, true);
  const prOut = await priceRankTool.run(prVal.value, { fetch: badFetch });
  assert.equal(prOut.ok, false);
  assert.equal(prOut.status, 502);

  const prNoPrice = priceRankTool.validate({ category: "data.defi" });
  if (prNoPrice.ok) {
    const out = await priceRankTool.run(prNoPrice.value, { fetch: badFetch });
    assert.equal(out.ok, false);
    assert.equal(out.status, 400);
  }

  const mpOut = await marketPulseTool.run({}, { fetch: badFetch });
  assert.equal(mpOut.ok, false);
  assert.equal(mpOut.status, 502);
});

test("bundle-vendor-onboarding and bundle-x402-seller-audit reject private/SSRF targets at validate()", () => {
  for (const bad of ["169.254.169.254", "127.0.0.1", "localhost", "10.0.0.1", "foo.internal"]) {
    const v = bundleVendorOnboardingTool.validate({ domain: bad });
    assert.equal(v.ok, false, `bundle-vendor-onboarding should reject ${bad}`);
  }
  assert.equal(bundleVendorOnboardingTool.validate({ domain: "stripe.com" }).ok, true);

  for (const badUrl of [
    "http://169.254.169.254/latest/meta-data/",
    "http://127.0.0.1/api/x402/test",
    "http://localhost/test",
    "http://10.0.0.5/test",
  ]) {
    const v = bundleX402SellerAuditTool.validate({ url: badUrl });
    assert.equal(v.ok, false, `bundle-x402-seller-audit should reject ${badUrl}`);
  }
  assert.equal(bundleX402SellerAuditTool.validate({ url: "https://sipiteno.com/api/x402/vat-check" }).ok, true);
});

test("x402-readiness-verdict unreachable output includes required headline field", () => {
  const out = readinessVerdict(
    { url: "https://example.com/api/x402/demo" },
    { reachable: false, status: null, url: "https://example.com/api/x402/demo", final_url: null, reason: "dns_failed" }
  );
  assert.equal(out.verdict, "unverifiable");
  assert.equal(typeof out.headline, "string");
  assert.ok(out.headline.length > 0);
  assert.equal(out.http_status, null);
});

test("x402-store-check advertises Celo rail (eip155:42220) when X402_CELO_API_KEY is configured", async () => {
  const req = { method: "GET", url: "/api/x402-store-check?domain=mudwtr.com", headers: { host: "sipiteno.com" }, query: { domain: "mudwtr.com" } };
  const res = makeMockRes();
  await storeCheckHandler(req, res, {
    env: {
      SIPI_X402_PAY_TO_WALLET: "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2",
      X402_CELO_API_KEY: "test-celo-key",
    },
  });
  assert.equal(res._status, 402);
  const networks = (res._body.accepts || []).map((a) => a.network);
  assert.deepEqual(networks, ["eip155:8453", "eip155:56", "eip155:42220"]);
  for (const a of res._body.accepts) {
    assert.equal(a.payTo.toLowerCase(), "0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2");
  }
  assert.equal(res._body.accepts[2].amount, "50000");
});

test("/api/mcp sets isError:true on invalid tool input and guards missing params", async () => {
  const mcpSrc = fs.readFileSync(path.join(__dirname, "../api/mcp.js"), "utf8");
  const mod = await import("data:text/javascript;base64," + Buffer.from(mcpSrc).toString("base64"));
  const mcpHandler = mod.default;

  const res1 = makeMockRes();
  mcpHandler({ method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "vat_check", arguments: {} } } }, res1);
  assert.equal(res1._status, 200);
  assert.equal(res1._body.result.isError, true);

  const res2 = makeMockRes();
  mcpHandler({ method: "POST", body: { jsonrpc: "2.0", id: 2, method: "tools/call" } }, res2);
  assert.equal(res2._status, 200);
  assert.equal(res2._body.result.isError, true);
});
