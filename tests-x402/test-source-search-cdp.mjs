import "./fixtures/legacy-settlement-proof.mjs";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { sourceSearchTool } from "../api/_lib/x402tools/source-search.mjs";
import { servePaid, challengeFor, resolveBaseFacilitator, CDP_FACILITATOR, PAYAI_FACILITATOR, BASE_CHAIN, USDC_BASE, BASE_PAYAI_WINDOW_START } from "../api/_lib/x402-paid.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const { privateKey } = crypto.generateKeyPairSync("ed25519");
const jwk = privateKey.export({ format: "jwk" });
const env = {
  SIPI_X402_PAY_TO_WALLET: PAYTO,
  X402_BASE_FACILITATOR: "cdp",
  CDP_API_KEY_ID: "test-cdp-key",
  CDP_API_KEY_SECRET: Buffer.concat([Buffer.from(jwk.d, "base64url"), Buffer.from(jwk.x, "base64url")]).toString("base64"),
};
const now = Date.parse("2027-01-01T16:00:00Z");
const windowNow = Date.parse(BASE_PAYAI_WINDOW_START);
assert.equal(sourceSearchTool.priceAtomic, 5000);
assert.equal(resolveBaseFacilitator(env, sourceSearchTool, now), "cdp");
assert.equal(resolveBaseFacilitator({ ...env, X402_BASE_FACILITATOR: "payai" }, sourceSearchTool, now), "cdp");
assert.equal(resolveBaseFacilitator(env, sourceSearchTool, windowNow), "payai", "approved maintenance window is preserved");
assert.equal(resolveBaseFacilitator({}, {}, now), "payai", "other routes keep the default");

const built = challengeFor(sourceSearchTool, PAYTO, { env, now });
assert.equal(built.challenge.facilitator, CDP_FACILITATOR);
const accepted = built.challenge.accepts.find(a => a.network === BASE_CHAIN);
assert.equal(accepted.payTo, PAYTO);
assert.equal(String(accepted.amount), "5000");

let n = 1;
async function call(useEnv = env, result = { ok: true, result: { candidates: [{ title: "test" }] } }, time = now) {
  const hits = [];
  const tool = { ...sourceSearchTool, run: async () => result };
  const fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith("/verify") || u.endsWith("/settle")) {
      hits.push({ url: u, body: JSON.parse(init.body), auth: Boolean(init.headers?.Authorization) });
      return new Response(JSON.stringify(u.endsWith("/verify") ? { isValid: true, payer: "0xpayer" } : { success: true, transaction: "0xtx", network: BASE_CHAIN, payer: "0xpayer" }));
    }
    return new Response("{}", { status: 200 });
  };
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; }, setHeader() {} };
  const payment = Buffer.from(JSON.stringify({
    x402Version: 2,
    accepted: { scheme: "exact", network: BASE_CHAIN, amount: "5000", asset: USDC_BASE, payTo: PAYTO },
    extensions: { "sign-in-with-x": {}, facilitators: {}, xrpl_opt_in: {} },
    payload: { signature: "0x00", authorization: { from: "0xabc", to: PAYTO, value: "5000", nonce: "0x" + (n++).toString(16).padStart(64, "0") } },
  })).toString("base64");
  const q = { q: "solid state battery" };
  await servePaid(tool, { method: "GET", url: tool.path + "?q=solid%20state%20battery", headers: { "payment-signature": payment }, query: q }, res, { fetch, env: useEnv, now: time });
  return { res, hits };
}

const good = await call();
assert.equal(good.res.code, 200, JSON.stringify(good.res.body));
assert.deepEqual(good.hits.map(h => h.url), [CDP_FACILITATOR + "/verify", CDP_FACILITATOR + "/settle"]);
for (const h of good.hits) {
  assert.equal(h.auth, true);
  assert.deepEqual(Object.keys(h.body.paymentPayload.extensions), ["bazaar"]);
  assert.equal(h.body.paymentRequirements.payTo, PAYTO);
}
const failed = await call(env, { ok: false, status: 404, error: "no_useful_results" });
assert.equal(failed.res.code, 404);
assert.equal(failed.res.body.charged, false);
assert.equal(failed.hits.filter(h => h.url.endsWith("/settle")).length, 0);

const missing = await call({ SIPI_X402_PAY_TO_WALLET: PAYTO });
assert.equal(missing.res.code, 503, JSON.stringify(missing.res.body));
assert.equal(missing.res.body.charged, false);
assert.equal(missing.hits.length, 0);

const maintenance = await call(env, undefined, windowNow);
assert.equal(maintenance.res.code, 200, JSON.stringify(maintenance.res.body));
assert.deepEqual(maintenance.hits.map(h => h.url), [PAYAI_FACILITATOR + "/verify", PAYAI_FACILITATOR + "/settle"]);
console.log("source-search CDP tests: passed");
process.exit(0);
