// tests for x402-price-benchmark (catalog price-distribution benchmark)
import { test } from "node:test";
import assert from "node:assert/strict";
import { priceBenchmarkTool, _resetBenchmarkCache } from "../api/_lib/x402tools/x402-price-benchmark.mjs";

const FIXTURE = {
  generated_at: "2026-12-15T09:00:00Z",
  overall: { count: 300, median_price: 0.002, p25: 0.002, p75: 0.005, min: 0.002, max: 0.05 },
  by_price: { "0.002": 210, "0.003": 60, "0.005": 30 },
  by_tag: {
    pricing: { count: 40, median_price: 0.003 },
    security: { count: 10, median_price: 0.005 },
  },
};

function mockFetch(calls, opts = {}) {
  return async (url) => {
    calls.push(url);
    if (opts.status != null) return { ok: false, status: opts.status, json: async () => ({}) };
    if (opts.badJson) return { ok: true, status: 200, json: async () => { throw new Error("invalid json"); } };
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(FIXTURE)) };
  };
}

async function runWith(opts = {}, q = priceBenchmarkTool.exampleQuery) {
  const calls = [];
  const out = await priceBenchmarkTool.run(priceBenchmarkTool.validate(q).value, { fetch: mockFetch(calls, opts) });
  return { out, calls };
}

test("module shape: slug/path/method/price/labels", () => {
  assert.equal(priceBenchmarkTool.slug, "x402-price-benchmark");
  assert.equal(priceBenchmarkTool.path, "/api/x402/x402-price-benchmark");
  assert.equal(priceBenchmarkTool.method, "GET");
  assert.equal(priceBenchmarkTool.priceAtomic, 3000);
  assert.equal(priceBenchmarkTool.priceLabel, "0.003");
  assert.equal(priceBenchmarkTool.serviceName, "Sipiteno x402 Price Benchmark");
  assert.deepEqual(priceBenchmarkTool.tags, ["x402", "pricing", "benchmark", "sellers", "catalog"]);
  assert.ok(priceBenchmarkTool.description.length <= 500, "description <= 500 chars");
  assert.ok(priceBenchmarkTool.description.includes("x402-price-benchmark"), "description names the slug");
});

test("exampleQuery values are strings and validate cleanly", () => {
  for (const v of Object.values(priceBenchmarkTool.exampleQuery)) assert.equal(typeof v, "string");
  const w = priceBenchmarkTool.validate(priceBenchmarkTool.exampleQuery);
  assert.equal(w.ok, true);
  assert.equal(w.value.price, 0.003);
  assert.equal(w.value.tag, "Security");
});

test("validate: missing price rejected", () => {
  const w = priceBenchmarkTool.validate({});
  assert.equal(w.ok, false);
  assert.equal(w.error, "price_required");
});

test("validate: non-numeric price rejected", () => {
  const w = priceBenchmarkTool.validate({ price: "abc" });
  assert.equal(w.ok, false);
  assert.equal(w.error, "price_invalid");
});

test("validate: zero and negative price rejected", () => {
  assert.equal(priceBenchmarkTool.validate({ price: "0" }).error, "price_out_of_range");
  assert.equal(priceBenchmarkTool.validate({ price: "-1" }).error, "price_out_of_range");
});

test("validate: price above 1000 rejected", () => {
  const w = priceBenchmarkTool.validate({ price: "2000" });
  assert.equal(w.ok, false);
  assert.equal(w.error, "price_out_of_range");
});

test("validate: optional tag may be omitted", () => {
  const w = priceBenchmarkTool.validate({ price: "0.003" });
  assert.equal(w.ok, true);
  assert.equal(w.value.tag, undefined);
});

test("run: above median with tag comparison", async () => {
  _resetBenchmarkCache();
  const { out } = await runWith({}, { price: "0.005", tag: "security" });
  assert.equal(out.ok, true);
  const r = out.result;
  assert.equal(r.price, 0.005);
  assert.equal(r.position, "above_median");
  assert.equal(r.pct_vs_median, 150);
  assert.deepEqual(r.overall, { median: 0.002, p25: 0.002, p75: 0.005, count: 300 });
  assert.equal(r.mode_price, 0.002);
  assert.equal(r.mode_count, 210);
  assert.equal(r.tag.tag, "security");
  assert.equal(r.tag.median_price, 0.005);
  assert.equal(r.tag.position, "at_median");
  assert.equal(r.tag.pct_vs_median, 0);
  assert.ok(Array.isArray(r.suggestion) && r.suggestion.length >= 1 && r.suggestion.length <= 2);
  assert.ok(r.suggestion[0].includes("150% above"), "above-median suggestion names the real pct");
  assert.equal(r.generated_at, "2026-12-15T09:00:00Z");
});

test("run: below median suggests testing a raise", async () => {
  _resetBenchmarkCache();
  const { out } = await runWith({}, { price: "0.001" });
  assert.equal(out.ok, true);
  assert.equal(out.result.position, "below_median");
  assert.equal(out.result.pct_vs_median, -50);
  assert.ok(out.result.suggestion[0].includes("below"));
});

test("run: at median holds", async () => {
  _resetBenchmarkCache();
  const { out } = await runWith({}, { price: "0.002" });
  assert.equal(out.ok, true);
  assert.equal(out.result.position, "at_median");
  assert.equal(out.result.pct_vs_median, 0);
  assert.ok(out.result.suggestion[0].includes("right at"));
});

test("run: tag path compares against the tag median", async () => {
  _resetBenchmarkCache();
  const { out } = await runWith({}, { price: "0.002", tag: "pricing" });
  assert.equal(out.ok, true);
  assert.equal(out.result.tag.tag, "pricing");
  assert.equal(out.result.tag.median_price, 0.003);
  assert.equal(out.result.tag.position, "below_median");
  assert.equal(out.result.tag.pct_vs_median, -33.3);
});

test("run: missing tag yields tag:null", async () => {
  _resetBenchmarkCache();
  const { out } = await runWith({}, { price: "0.003" });
  assert.equal(out.ok, true);
  assert.equal(out.result.tag, null);
  assert.equal(out.result.suggestion.length, 1);
});

test("run: unknown tag yields tag:null with a first-mover suggestion", async () => {
  _resetBenchmarkCache();
  const { out } = await runWith({}, { price: "0.003", tag: "images" });
  assert.equal(out.ok, true);
  assert.equal(out.result.tag, null);
  assert.ok(out.result.suggestion.some((s) => s.includes("images")));
});

test("run: HTTP failure -> benchmark_data_unavailable, no payment taken", async () => {
  _resetBenchmarkCache();
  const { out, calls } = await runWith({ status: 503 });
  assert.equal(out.ok, false);
  assert.equal(out.status, 502);
  assert.equal(out.error, "benchmark_data_unavailable");
  assert.equal(out.note, "no payment was taken");
  assert.equal(calls.length, 1);
});

test("run: unreadable JSON body -> benchmark_data_unavailable, no payment taken", async () => {
  _resetBenchmarkCache();
  const { out } = await runWith({ badJson: true });
  assert.equal(out.ok, false);
  assert.equal(out.error, "benchmark_data_unavailable");
  assert.equal(out.note, "no payment was taken");
});

test("cache: two runs hit the data URL once", async () => {
  _resetBenchmarkCache();
  const calls = [];
  const f = mockFetch(calls);
  const q = priceBenchmarkTool.validate({ price: "0.003" }).value;
  const a = await priceBenchmarkTool.run(q, { fetch: f });
  const b = await priceBenchmarkTool.run(q, { fetch: f });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(calls.length, 1);
});

test("cache: failure is not cached - a later run refetches", async () => {
  _resetBenchmarkCache();
  const calls = [];
  let fail = true;
  const f = async (url) => {
    calls.push(url);
    return fail ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(FIXTURE)) };
  };
  const q = priceBenchmarkTool.validate({ price: "0.003" }).value;
  const bad = await priceBenchmarkTool.run(q, { fetch: f });
  assert.equal(bad.ok, false);
  fail = false;
  const good = await priceBenchmarkTool.run(q, { fetch: f });
  assert.equal(good.ok, true);
  assert.equal(calls.length, 2);
});
