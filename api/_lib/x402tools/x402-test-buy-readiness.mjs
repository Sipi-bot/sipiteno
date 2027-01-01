// x402-test-buy-readiness: simulate the automated test-buy that agent buyers
// run before they trust a seller (Lumi-style vendor trust lists, Dec 2026).
// A buyer script does five things: hits the endpoint and expects a fast 402,
// reads payment details, looks for a free preview, checks the seller manifest,
// and measures latency. Fail any step and the buyer moves on. This tool runs
// the same five checks on any paid URL and returns pass/fail per step with
// fixes. SaaS analog: onboarding verification / vendor risk scoring.
// $0.002 USDC on Base.
import { assertPublicHttpUrl, guardedFetch, mapGuardError, UPSTREAM_DEADLINE_MS } from "../ssrf-guard.mjs";
import { bounded } from "./provider-retry.mjs";
import { parsePublicUrl } from "./net.mjs";

const PROBES = 3;
const TIMEOUT_MS = UPSTREAM_DEADLINE_MS;

export const testBuyReadinessTool = {
  slug: "x402-test-buy-readiness",
  path: "/api/x402/x402-test-buy-readiness",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Test-Buy Readiness",
  tags: ["x402", "security", "apis"],
  description:
    "x402-test-buy-readiness: Simulate the automated test-buy agent buyers run before trusting a seller. Five checks on any paid URL: fast 402 answer, payment details in the 402, free preview available, seller manifest lists the tool, median latency under 1.5s. Each miss costs buyer trust; pass all five and you are test-buy ready. Returns per-check pass/fail with fixes. $0.002 USDC on Base.",
  params: {
    url: { description: "Paid endpoint URL to test-buy, e.g. https://seller.com/api/x402/tool" },
  },
  required: ["url"],
  exampleQuery: {
    url: "https://sipiteno.com/api/x402/x402-seller-score",
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string" },
      score: { type: "number" },
      grade: { type: "string" },
      test_buy_pass: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["url", "score", "grade", "test_buy_pass", "checks", "fixes", "checked_at"],
  },
  outputExample: {
    url: "https://example.com/api/premium",
    score: 80,
    grade: "B",
    test_buy_pass: false,
    checks: [
      { key: "answers_402_fast", pass: true, weight: 25 },
      { key: "payment_details_present", pass: true, weight: 20 },
      { key: "preview_available", pass: true, weight: 15 },
      { key: "manifest_listed", pass: false, weight: 20 },
      { key: "median_latency_ok", pass: true, weight: 20 },
    ],
    fixes: ["Add the tool URL to your /.well-known/x402 manifest - buyers verify the listing before paying."],
    checked_at: "2026-12-17T00:00:00.000Z",
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  validate(q) {
    const url = typeof q?.url === "string" ? q.url.trim() : "";
    if (!/^https?:\/\/.+\..+/.test(url)) return { ok: false, error: "invalid_url", hint: "send url= with the full paid endpoint URL" };
    try { new URL(url); } catch { return { ok: false, error: "invalid_url", hint: "url must parse" }; }
    const parsed = parsePublicUrl(url);
    if (!parsed.ok) return { ok: false, error: parsed.error === "invalid_url" ? "invalid_url" : "host_not_allowed", hint: "url must be a public host" };
    return { ok: true, value: { url } };
  },
  async run(v, ctx) {
    const deadline = Date.now() + 15000;
    const fetchImpl = ctx?.fetch || ((url, init) => guardedFetch(url, init, { lookup: ctx?.lookup }));
    try {
      await bounded(assertPublicHttpUrl(v.url, ctx?.lookup), Math.min(TIMEOUT_MS, deadline - Date.now()));
    } catch (e) {
      if (e && (e.name === "TimeoutError" || e.name === "AbortError")) return { ok: false, status: 424, error: "upstream_timeout", charged: false, note: "no payment was taken" };
      const mapped = mapGuardError(e);
      if (mapped) return mapped;
      if (String(e && e.message) === "dns_failure") return { ok: false, status: 424, error: "dns_failure" };
      return { ok: false, status: 400, error: "host_not_allowed" };
    }
    // One 15s budget covers DNS, three endpoint probes and the manifest; each
    // request is still capped at 5s. Partial results are scored only if at least
    // one probe of the target endpoint returned a readable response.
    let targetResponses = 0;
    let sawTimeout = false;
    let blocked = null;
    const _f = async (url, _init = {}) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        const err = new Error("upstream_timeout");
        err.status = 424;
        sawTimeout = true;
        throw err;
      }
      const ctl = new AbortController();
      try {
        return await bounded((async () => {
          const res = await fetchImpl(url, { ..._init, signal: ctl.signal });
          if (res.status >= 500) throw new Error("upstream_http_" + res.status);
          const text = await res.text();
          return { status: res.status, text: async () => text };
        })(), Math.min(TIMEOUT_MS, remaining), () => ctl.abort());
      } catch (e) {
        const mapped = mapGuardError(e);
        if (mapped && mapped.status === 400 && !blocked) blocked = mapped;
        if (e && (e.name === "TimeoutError" || e.name === "AbortError" || e.message === "upstream_timeout")) {
          sawTimeout = true;
          const err = new Error("upstream_timeout");
          err.status = 424;
          throw err;
        }
        throw e;
      }
    };
    const u = new URL(v.url);
    const origin = u.origin;
    const defs = [
      { key: "answers_402_fast", weight: 25, fix: "Answer GET with a 402 status within 3s - buyers abort slow or missing payment walls." },
      { key: "payment_details_present", weight: 20, fix: "Include payment details (payTo, price, network) in the 402 body or headers - buyers parse them to pay you." },
      { key: "preview_available", weight: 15, fix: "Expose a free preview endpoint - buyers trial the data quality before a paid test-buy." },
      { key: "manifest_listed", weight: 20, fix: "Add the tool URL to your /.well-known/x402 manifest - buyers verify the listing before paying." },
      { key: "median_latency_ok", weight: 20, fix: "Keep median probe latency under 1.5s - buyers time out well before that." },
    ];
    const pass = {};
    const fixes = [];
    let ms402 = null;

    // probe 1: the paid endpoint itself
    const t0 = Date.now();
    let body = "", status = 0, fast = false;
    try {
      const res = await _f(v.url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      status = res.status;
      body = await res.text();
      targetResponses++;
      ms402 = Date.now() - t0;
      fast = ms402 <= 3000;
      pass.answers_402_fast = status === 402 && fast;
    } catch (e) {
      pass.answers_402_fast = false;
    }

    pass.payment_details_present = /paysrc|payto|pay_to|amount|usdc|payment-required|x-payment/i.test(body) || /x-payment/i.test(String(status ? "" : ""));
    pass.preview_available = /preview/i.test(body) || /preview/i.test(v.url);

    // manifest listing
    try {
      const mr = await _f(origin + "/.well-known/x402", { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const mtext = await mr.text();
      pass.manifest_listed = mr.status === 200 && mtext.includes(v.url);
    } catch (e) {
      pass.manifest_listed = false;
    }

    // latency: two more probes, median of all successful
    const lats = [];
    if (ms402 != null) lats.push(ms402);
    for (let i = 0; i < PROBES - 1; i++) {
      const t1 = Date.now();
      try {
        const r2 = await _f(v.url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        await r2.text();
        targetResponses++;
        lats.push(Date.now() - t1);
      } catch (e) {
        // A slow repeat probe is a latency miss, not a failed purchase check.
      }
      const pause = Math.min(250, deadline - Date.now());
      if (i < PROBES - 2 && ctx?.probeDelay !== 0 && pause > 0) await new Promise(r => setTimeout(r, pause));
    }
    if (blocked) return { ...blocked, charged: false, note: "no payment was taken" };
    if (targetResponses === 0) return { ok: false, status: 424, error: sawTimeout ? "upstream_timeout" : "upstream_unavailable", charged: false, note: "no payment was taken" };
    const sorted = [...lats].sort((a, b) => a - b);
    const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0;
    pass.median_latency_ok = sorted.length >= 2 && median <= 1500;

    let score = 0;
    const checks = defs.map(d => {
      if (pass[d.key]) score += d.weight; else fixes.push(d.fix);
      return { key: d.key, pass: !!pass[d.key], weight: d.weight };
    });
    return {
      ok: true,
      result: {
        url: v.url,
        score,
        grade: this.gradeOf(score),
        test_buy_pass: score === 100,
        checks,
        fixes,
        checked_at: new Date().toISOString(),
      },
    };
  },
};
