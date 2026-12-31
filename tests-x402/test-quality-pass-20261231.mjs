#!/usr/bin/env node
// Regression test suite for the 2026-12-31 full API quality pass (all ~1,038 routes).
import assert from "node:assert/strict";
import { TOOLS } from "../api/x402/[tool].mjs";
import { PAID } from "../api/mcp-x402.mjs";
import x402IndexHandler from "../api/x402/index.mjs";
import storeCheckHandler from "../api/x402-store-check.mjs";
import { wrapFetch, PROD_FETCH_SYM } from "../api/_lib/ssrf-guard.mjs";
import { capFetchTimeout } from "../api/_lib/x402tools/common.mjs";

let passed = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passed++;
}

function mockRes() {
  const r = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
  };
  return r;
}

// 1. SSRF: capFetchTimeout(globalThis.fetch) preserves PROD_FETCH_SYM and wrapFetch blocks private/metadata IPs
const capped = capFetchTimeout(globalThis.fetch);
ok(capped[PROD_FETCH_SYM] === true, "capFetchTimeout(globalThis.fetch) preserves PROD_FETCH_SYM");

let ssrfCalls = 0;
const spyFetch = async (url) => { ssrfCalls++; return new Response("leaked", { status: 200 }); };
const guardedSpy = wrapFetch(spyFetch);
for (const badUrl of [
  "http://169.254.169.254/latest/meta-data/",
  "http://127.0.0.1/admin",
  "http://localhost/secret",
  "http://[::1]/",
  "http://10.0.0.1/internal",
]) {
  await assert.rejects(() => guardedSpy(badUrl), /host_not_allowed/, `wrapFetch blocks ${badUrl}`);
  passed++;
}
ok(ssrfCalls === 0, "spyFetch never invoked for private/metadata URLs");

// Check all 13 previously vulnerable SSRF tools never invoke fetch for metadata IP
const ssrfSlugs = [
  "x402-aws-fiat-verdict", "x402-bulk-probe", "x402-lifecycle-audit",
  "x402-lnbtc-readiness", "x402-agent-readiness", "x402-foundation-readiness",
  "x402-monetization-gateway-readiness", "x402-mcp-listing-check",
  "x402-sla-check", "x402-quote-stability-check", "x402-overcharge-guard",
  "x402-buyer-conformance-suite", "bundle-x402-seller-audit",
];
for (const slug of ssrfSlugs) {
  const t = TOOLS[slug];
  ok(Boolean(t), `SSRF tool ${slug} exists`);
  const ex = { ...(t.exampleQuery || {}) };
  const urlKey = Object.keys(ex).find((k) => /url|uri|site|endpoint|host|target/i.test(k)) || "url";
  ex[urlKey] = "http://169.254.169.254/latest/meta-data/";
  let leaked = false;
  const tf = async (u) => { if (String(u).includes("169.254.169.254")) leaked = true; throw new Error("blocked"); };
  const v = t.validate(ex);
  if (v && v.ok) {
    try { await t.run(v.value, { fetch: tf, env: {} }); } catch {}
  }
  ok(!leaked, `${slug} blocks metadata IP 169.254.169.254`);
}

// 2. Fail-closed billing: bad inputs & upstream failures must return ok:false (never charge buyer)
const jwtBad = await TOOLS["x402-jwt-decode"].run(TOOLS["x402-jwt-decode"].validate({ jwt: "not-a-jwt" }).value);
ok(jwtBad.ok === false && jwtBad.status === 400, "x402-jwt-decode fails closed (400) on malformed JWT");

const romanBad = await TOOLS["x402-roman-convert"].run(TOOLS["x402-roman-convert"].validate({ roman: "IIII" }).value);
ok(romanBad.ok === false && romanBad.status === 400, "x402-roman-convert fails closed (400) on invalid roman");

const durBad = await TOOLS["x402-duration-format"].run(TOOLS["x402-duration-format"].validate({ value: "not-a-duration" }).value);
ok(durBad.ok === false && durBad.status === 400, "x402-duration-format fails closed (400) on unparseable duration");

const morseBad = await TOOLS["x402-morse-code"].run(TOOLS["x402-morse-code"].validate({ text: "🚀", mode: "encode" }).value);
ok(morseBad.ok === false && morseBad.status === 400, "x402-morse-code fails closed (400) on unsupported char");

// 3. 405 Method Not Allowed on standalone routes
{
  const res1 = mockRes();
  await x402IndexHandler({ method: "DELETE", url: "/api/x402", headers: {}, query: {} }, res1);
  ok(res1.statusCode === 405 && Boolean(res1.headers["allow"]), "/api/x402 DELETE -> 405 with Allow header");

  const res2 = mockRes();
  await storeCheckHandler({ method: "DELETE", url: "/api/x402-store-check", headers: {}, query: {} }, res2);
  ok(res2.statusCode === 405 && Boolean(res2.headers["allow"]), "/api/x402-store-check DELETE -> 405 with Allow header");
}

// 4. Runtime/edge-case fixes
{
  const bf = await TOOLS["x402-price-band-fit"].run(TOOLS["x402-price-band-fit"].validate(TOOLS["x402-price-band-fit"].exampleQuery).value);
  ok(bf.ok === true, "x402-price-band-fit succeeds on example");
  ok(bf.result.market.bands.every((b) => b.price_high === null || Number.isFinite(b.price_high)), "x402-price-band-fit has no Infinity in market.bands");

  const qdBad = TOOLS["x402-queue-depth"].validate({ arrival_rate: "5", service_rate: "-1" });
  ok(qdBad.ok === false && qdBad.status === 400, "x402-queue-depth rejects negative service_rate with 400");
  const qdStr = TOOLS["x402-queue-depth"].validate({ arrival_rate: "abc", service_rate: "2" });
  ok(qdStr.ok === false && qdStr.status === 400, "x402-queue-depth rejects non-numeric arrival_rate with 400");

  const mdBad = TOOLS["x402-manifest-diff"].validate({ a: "http://[bad", b: "sipiteno.com" });
  ok(mdBad.ok === false && mdBad.status === 400, "x402-manifest-diff rejects invalid URL cleanly (400, no throw)");
}

// 5. All 6 restored PayAPI tools registered & working
const restored = [
  "x402-extract-bloodtypes", "x402-extract-imeis", "x402-extract-pluscodes",
  "x402-extract-shoesizes", "x402-extract-vins", "x402-morse-code",
];
const paidSet = new Set(PAID.map((p) => p.slug));
for (const slug of restored) {
  const t = TOOLS[slug];
  ok(Boolean(t) && paidSet.has(slug), `Restored tool ${slug} registered in TOOLS and PAID`);
  const v = t.validate(t.exampleQuery);
  ok(v.ok === true, `Restored tool ${slug} validates exampleQuery`);
  const out = await t.run(v.value, { fetch, env: {} });
  ok(out.ok === true, `Restored tool ${slug} runs cleanly on exampleQuery`);
}

console.log(`PASS: test-quality-pass-20261231 (${passed} assertions passed)`);
