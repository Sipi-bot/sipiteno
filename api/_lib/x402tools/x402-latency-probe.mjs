import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-latency-probe: performance benchmark for paid x402 endpoints. Probes a
// URL's 402 challenge 3 times, reports median/first TTFB, payload size, status
// stability, and a plain verdict: fast / slow / flaky. No payment is spent on
// the target. Charged $0.005 when the benchmark resolves; bad input costs nothing.

import { parsePublicUrl } from "./net.mjs";

function num(a) {
  try {
    if (a == null || a === "") return null;
    const v = Number(String(a).trim());
    if (!Number.isFinite(v) || v <= 0 || v > 1e9) return null;
    return v;
  } catch { return null; }
}

export const latencyProbeTool = {
  slug: "x402-latency-probe",
  path: "/api/x402/x402-latency-probe",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Latency Probe",
  tags: ["x402", "latency", "performance", "benchmark", "agents"],
  description:
    "x402 latency probe: Is this paid API fast enough for my agent before I commit budget? Send any x402 endpoint URL and I probe its 402 challenge 3 times: median and first-byte latency in ms, challenge payload size, status stability, and a plain verdict: fast / slow / flaky. No payment reaches the target - free challenge probes only. Charged when the benchmark resolves. $0.005 USDC on Base. Preview at /api/x402/x402-latency-probe-preview.",
  params: {
    endpoint: { description: "The paid endpoint URL to benchmark, e.g. https://seller.com/api/x402/tool" },
  },
  required: ["endpoint"],
  exampleQuery: { endpoint: "https://sipiteno.com/api/x402/x402-catalog-stats" },
  outputSchema: {
    type: "object",
    properties: { median_ms: { type: "number" }, verdict: { type: "string" }, "endpoint": { "type": "string" }, "probes": { "type": "number" }, "statuses": { "type": "array" }, "ttfb_ms": { "type": "array" }, "payload_bytes": { "type": "number" }, "challenge_price": { "type": "number" } },
    required: ["median_ms", "verdict"],
  },
  outputExample: {
      "endpoint": "https://sipiteno.com/api/x402/x402-catalog-stats",
      "probes": 3,
      "statuses": [
        402,
        402,
        402
      ],
      "ttfb_ms": [
        294,
        235,
        227
      ],
      "median_ms": 235,
      "payload_bytes": 4320,
      "challenge_price": 0.005,
      "verdict": "fast: median 235 ms across 3 stable 402 probes, payload 4.3 KB - safe for high-frequency agent loops"
    },
  validate(q) {
    const raw = String(q?.endpoint || "").trim();
    if (!/^https?:\/\//i.test(raw) || raw.length > 500) return { ok: false, error: "invalid_endpoint", hint: "a URL like https://seller.com/api/x402/tool" };
    const p = parsePublicUrl(raw);
    if (!p.ok) return { ok: false, error: "invalid_endpoint", hint: p.error };
    return { ok: true, value: { endpoint: p.url.href } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const ttfb = [];
    const statuses = [];
    let payloadBytes = 0;
    let sawChallenge = false;
    let challengePrice = null;
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      try {
        const res = await _f(v.endpoint, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, redirect: "manual" });
        const ms = Date.now() - t0;
        ttfb.push(ms);
        statuses.push(res.status);
        const text = await res.text();
        payloadBytes = Math.max(payloadBytes, text.length);
        if (res.status === 402) {
          sawChallenge = true;
          try {
            const body = JSON.parse(text);
            const accepts = (body && body.accepts) || (body && body.error && body.error.accepts) || [];
            const first = Array.isArray(accepts) ? accepts[0] : null;
            if (first) {
              const raw = first.maxAmountRequired != null ? first.maxAmountRequired : first.amount;
              const n = raw != null ? Number(raw) : null;
              if (n != null && Number.isFinite(n) && n > 0) challengePrice = n / 1e6;
            }
          } catch {}
        }
      } catch {
        statuses.push(0);
        ttfb.push(Date.now() - t0);
      }
      if (i < 2) await new Promise((r) => setTimeout(r, 400));
    }
    const sorted = [...ttfb].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const stable = statuses.every((s) => s === statuses[0] && s > 0);
    let verdict;
    if (!statuses.some((s) => s > 0)) verdict = "unreachable: all 3 probes failed - do not budget for this endpoint";
    else if (!sawChallenge) verdict = "not-paid: no 402 challenge returned (" + statuses.join("/") + ") - this endpoint is not an x402 seller";
    else if (!stable) verdict = "flaky: statuses vary (" + statuses.join("/") + "), median " + median + " ms - expect intermittent agent failures";
    else if (median <= 600) verdict = "fast: median " + median + " ms across 3 stable 402 probes, payload " + Math.round(payloadBytes / 100) / 10 + " KB - safe for high-frequency agent loops";
    else if (median <= 2000) verdict = "acceptable: median " + median + " ms, payload " + Math.round(payloadBytes / 100) / 10 + " KB - fine for batch jobs, think twice for real-time loops";
    else verdict = "slow: median " + median + " ms, payload " + Math.round(payloadBytes / 100) / 10 + " KB - budget timeouts or a retry wrapper for agents";
    return { ok: true, result: { endpoint: v.endpoint, probes: 3, statuses, ttfb_ms: ttfb, median_ms: median, payload_bytes: payloadBytes, challenge_price: challengePrice, verdict } };
  },
};
