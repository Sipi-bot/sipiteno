import "./fixtures/legacy-settlement-proof.mjs";
// Offline regression tests: upstream failures must not settle, previews must guard redirects.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const root = process.env.TEST_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
process.env.SIPI_X402_PAY_TO_WALLET = PAYTO;

const { translateTool } = await load("api/_lib/x402tools/x402-translate.mjs");
const { weatherForecastTool } = await load("api/_lib/x402tools/weather-forecast.mjs");
const { testBuyReadinessTool } = await load("api/_lib/x402tools/x402-test-buy-readiness.mjs");
const { servePaid } = await load("api/_lib/x402-paid.mjs");
const { serveGenericPreview } = await load("api/_lib/x402tools/preview.mjs");

// Accelerate time while keeping Date.now and timers consistent.
const SPEED = 100;
const realNow = Date.now;
const realSetTimeout = globalThis.setTimeout;
const baseReal = performance.now();
const baseDate = realNow();
Date.now = () => Math.round(baseDate + (performance.now() - baseReal) * SPEED);
globalThis.setTimeout = (fn, ms = 0, ...args) => realSetTimeout(fn, Math.max(0, ms / SPEED), ...args);
AbortSignal.timeout = (ms) => {
  const c = new AbortController();
  globalThis.setTimeout(() => { const e = new Error("timeout"); e.name = "TimeoutError"; c.abort(e); }, ms);
  return c.signal;
};

const originalFetch = globalThis.fetch;
globalThis.fetch = async (url) => { throw new Error("unexpected real network call: " + url); };

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log("PASS", name); }
  catch (e) { failures.push(name); console.error("FAIL", name, "-", e && e.message ? e.message : e); }
  finally { globalThis.fetch = async (url) => { throw new Error("unexpected real network call: " + url); }; }
}
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
const mkRes = () => ({
  code: 0, h: {}, body: null,
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
  end() { return this; },
  setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
});
let nonce = 1;
function header(tool) {
  const accepted = { scheme: "exact", network: "eip155:8453", amount: String(tool.priceAtomic), asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", payTo: PAYTO };
  const authorization = { from: "0xabc", to: PAYTO, value: accepted.amount, nonce: "0x" + (nonce++).toString(16).padStart(64, "0") };
  return Buffer.from(JSON.stringify({ x402Version: 2, accepted, payload: { signature: "0x00", authorization } })).toString("base64");
}
const target = "https://seller.example/api/paid";
let serial = 0;
let ip = 0;
async function paid(tool, upstream, query = tool.exampleQuery) {
  const res = mkRes();
  let settlements = 0;
  const fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/verify")) return json({ isValid: true, payer: "0xpayer" });
    if (u.endsWith("/settle")) { settlements++; return json({ success: true, transaction: "0x" + "1".repeat(64), network: "eip155:8453", payer: "0xpayer" }); }
    if (u.includes("posthog")) return json({});
    return upstream(u, init);
  };
  const qs = new URLSearchParams(query).toString();
  await servePaid(tool, { method: "GET", url: tool.path + "?" + qs, headers: { "payment-signature": header(tool) }, query }, res, { fetch, lookup, env: { SIPI_X402_PAY_TO_WALLET: PAYTO } });
  return { res, settlements };
}
async function preview(tool, query, deps = {}) {
  const res = mkRes();
  await serveGenericPreview(tool, { headers: { "x-forwarded-for": "test-" + (++ip) }, query }, res, { lookup, ...deps });
  return res;
}
function assertUncharged(p, status = 502) {
  assert.equal(p.res.code, status, JSON.stringify(p.res.body));
  assert.equal(p.res.body.charged, false, JSON.stringify(p.res.body));
  assert.equal(p.settlements, 0);
}
function timedOut() { const e = new Error("timed out"); e.name = "TimeoutError"; throw e; }
const hang = (_u, init = {}) => new Promise((_, reject) => {
  const fail = () => { const e = new Error("aborted"); e.name = "AbortError"; reject(e); };
  if (init.signal?.aborted) fail();
  else init.signal?.addEventListener("abort", fail, { once: true });
});
const sellerBody = { payTo: "0xabc", amount: "2000", preview: "https://seller.example/preview" };
const translation = (translatedText = "Привіт, світе") => ({ responseStatus: 200, quotaFinished: false, responseData: { translatedText, match: 0.99 }, matches: [] });
function forecast(n = 7) {
  return { daily: {
    time: Array.from({ length: n }, (_, i) => "2027-01-" + String(i + 1).padStart(2, "0")),
    temperature_2m_max: Array(n).fill(15),
    temperature_2m_min: Array(n).fill(8),
    precipitation_sum: Array(n).fill(0),
    wind_speed_10m_max: Array(n).fill(10),
    weather_code: Array(n).fill(0),
  } };
}
const geo = { results: [{ name: "Lisbon", latitude: 38.72, longitude: -9.14, country: "Portugal" }] };
const weather = (data, g = geo) => async (u) => u.includes("geocoding-api") ? json(g) : json(data);

await test("test-buy: all timeouts -> 424, no settlement", async () => {
  assertUncharged(await paid(testBuyReadinessTool, async () => timedOut(), { url: target }), 424);
});
await test("test-buy: all network failures -> 424, no settlement", async () => {
  assertUncharged(await paid(testBuyReadinessTool, async () => { throw new Error("connect ECONNREFUSED"); }, { url: target }), 424);
});
await test("test-buy: manifest only does not make a dead target chargeable", async () => {
  assertUncharged(await paid(testBuyReadinessTool, async (u) => {
    if (u.includes("well-known")) return json({ resources: [target] });
    return timedOut();
  }, { url: target }), 424);
});
await test("test-buy: hanging requests respect 15s total", async () => {
  const start = Date.now();
  const out = await testBuyReadinessTool.run({ url: target }, { fetch: hang, lookup });
  const elapsed = Date.now() - start;
  assert.equal(out.ok, false);
  assert.equal(out.status, 424);
  assert.ok(elapsed <= 16000, "elapsed " + elapsed);
});
await test("test-buy: free preview fails when all probes fail", async () => {
  const p = await preview(testBuyReadinessTool, { url: target }, { fetch: async () => timedOut() });
  assert.equal(p.code, 424, JSON.stringify(p.body));
  assert.equal(p.body.charged, false);
});
await test("test-buy: healthy and partial results still succeed", async () => {
  const good = await paid(testBuyReadinessTool, async (u) => u.includes("well-known") ? json({ resources: [target] }) : json(sellerBody, 402), { url: target });
  assert.equal(good.res.code, 200, JSON.stringify(good.res.body));
  assert.equal(good.settlements, 1);
  let n = 0;
  const partial = await testBuyReadinessTool.run({ url: target }, { lookup, probeDelay: 0, fetch: async (u) => {
    if (u.includes("well-known")) return json({ resources: [target] });
    if (n++ === 0) return timedOut();
    return json(sellerBody, 402);
  } });
  assert.equal(partial.ok, true);
});

await test("test-buy preview: redirect to private address is blocked", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ u, redirect: init.redirect });
    if (u.startsWith("http://127.0.0.1")) return json(sellerBody, 402);
    return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } });
  };
  const p = await preview(testBuyReadinessTool, { url: target + "?case=" + (++serial) });
  assert.ok(calls.length > 0);
  assert.ok(calls.every(c => c.redirect === "manual"), JSON.stringify(calls));
  assert.ok(!calls.some(c => c.u.includes("127.0.0.1")), JSON.stringify(calls));
  assert.equal(p.code, 400, JSON.stringify(p.body));
  assert.equal(p.body.error, "host_not_allowed");
  assert.equal(p.body.charged, false);
});
await test("test-buy preview: manifest redirect to private DNS result is blocked", async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("well-known")) return new Response(null, { status: 302, headers: { location: "https://internal.example/admin" } });
    return json(sellerBody, 402);
  };
  const p = await preview(testBuyReadinessTool, { url: target + "?case=" + (++serial) }, {
    lookup: async (host) => [{ address: host === "internal.example" ? "10.0.0.5" : "93.184.216.34", family: 4 }],
  });
  assert.ok(!calls.some(u => u.includes("internal.example")), JSON.stringify(calls));
  assert.equal(p.code, 400, JSON.stringify(p.body));
  assert.equal(p.body.charged, false);
});
await test("test-buy preview: public redirect is followed", async () => {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u === target + "?public=1") return new Response(null, { status: 302, headers: { location: "/moved" } });
    if (u.includes("well-known")) return json({ resources: [target + "?public=1"] });
    return json(sellerBody, 402);
  };
  const p = await preview(testBuyReadinessTool, { url: target + "?public=1" });
  assert.equal(p.code, 200, JSON.stringify(p.body));
  assert.equal(p.body.charged, false);
});

await test("translate: valid translation settles once", async () => {
  const p = await paid(translateTool, async () => json(translation()));
  assert.equal(p.res.code, 200, JSON.stringify(p.res.body));
  assert.equal(p.settlements, 1);
});
for (const [name, value] of [
  ["non-string", 123], ["object", { text: "x" }], ["blank", "   "],
  ["quota warning", "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY. NEXT AVAILABLE IN 24 HOURS"],
]) {
  await test("translate: " + name + " is not charged", async () => {
    assertUncharged(await paid(translateTool, async () => json(translation(value))));
  });
}
await test("weather: complete forecast settles once", async () => {
  const p = await paid(weatherForecastTool, weather(forecast()));
  assert.equal(p.res.code, 200, JSON.stringify(p.res.body));
  assert.equal(p.settlements, 1);
});
await test("weather: dates without forecast values are not charged", async () => {
  assertUncharged(await paid(weatherForecastTool, weather({ daily: { time: ["2027-01-01"] } })));
});
for (const field of ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "wind_speed_10m_max", "weather_code"]) {
  await test("weather: missing " + field + " is not charged", async () => {
    const d = forecast(); d.daily[field][2] = null;
    assertUncharged(await paid(weatherForecastTool, weather(d)));
  });
}
await test("weather: fewer days than requested are not charged", async () => {
  assertUncharged(await paid(weatherForecastTool, weather(forecast(3))));
});
await test("weather: invalid geocoding coordinates are not charged", async () => {
  assertUncharged(await paid(weatherForecastTool, weather(forecast(), { results: [{ name: "Lisbon" }] })));
});

for (const tool of [translateTool, weatherForecastTool]) {
  const success = (u) => tool === translateTool ? json(translation()) : u.includes("geocoding-api") ? json(geo) : json(forecast());
  for (const form of ["seconds", "date"]) {
    await test(tool.slug + ": honours Retry-After " + form, async () => {
      const starts = [];
      const p = await paid(tool, async (u) => {
        starts.push(Date.now());
        if (starts.length === 1) {
          const value = form === "seconds" ? "2" : new Date(Date.now() + 3000).toUTCString();
          return json({}, 429, { "Retry-After": value });
        }
        return success(u);
      });
      assert.equal(p.res.code, 200, JSON.stringify(p.res.body));
      assert.ok(starts[1] - starts[0] >= 1800, "waited " + (starts[1] - starts[0]));
    });
  }
  await test(tool.slug + ": long Retry-After fails without retrying early", async () => {
    let calls = 0;
    const p = await paid(tool, async () => { calls++; return json({}, 429, { "Retry-After": "120" }); });
    assertUncharged(p);
    assert.equal(calls, 1);
  });
  await test(tool.slug + ": short retry recovers", async () => {
    let calls = 0;
    const p = await paid(tool, async (u) => (++calls === 1 ? json({}, 503) : success(u)));
    assert.equal(p.res.code, 200, JSON.stringify(p.res.body));
    assert.equal(p.settlements, 1);
  });
  await test(tool.slug + ": total upstream time is at most 12s", async () => {
    const start = Date.now();
    const v = tool.validate(tool.exampleQuery).value;
    const out = await tool.run(v, { fetch: async (u, init) => {
      if (tool === weatherForecastTool && u.includes("geocoding-api")) {
        await new Promise(r => setTimeout(r, 2500));
        return json({}, 503);
      }
      return hang(u, init);
    } });
    const elapsed = Date.now() - start;
    assert.equal(out.ok, false, JSON.stringify(out));
    assert.equal(out.status, 502);
    assert.ok(elapsed <= 13000, "elapsed " + elapsed);
  });
}

await test("OpenAPI documents uncharged upstream errors", async () => {
  const oa = JSON.parse(readFileSync(path.join(root, "public/openapi.json"), "utf8"));
  for (const tool of [translateTool, weatherForecastTool]) {
    const r = oa.paths[tool.path].get.responses["502"];
    assert.ok(r, tool.slug + " missing 502");
    assert.match(r.description, /charged: false/);
  }
  assert.match(oa.paths[testBuyReadinessTool.path].get.responses["200"].description, /at least one probe/);
});

globalThis.fetch = originalFetch;
console.log(passed + " passed, " + failures.length + " failed");
process.exit(failures.length ? 1 : 0);
