import { guardedFetch, wrapFetch } from "../ssrf-guard.mjs";
// x402-sla-probe: latency-probe's bigger sibling. One paid call fires up to 5
// free 402-challenge probes at the same endpoint and returns p50/p95 latency,
// jitter, success rate, and an SLA verdict: stable / acceptable / flaky / down.
// Buyers use it to judge whether a seller can handle their batch jobs.
// Charged $0.005 when the probe set resolves.

import { parsePublicUrl } from "./net.mjs";

export const slaProbeTool = {
  slug: "x402-sla-probe",
  path: "/api/x402/x402-sla-probe",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 SLA Probe",
  tags: ["x402", "latency", "sla", "probe", "agents"],
  description:
    "One slow call tells you little. Send an endpoint URL and I fire up to 5 free 402-challenge probes at it (no payment reaches the seller), then return p50 and p95 latency in ms, jitter, success rate, challenge price, and a plain verdict: stable / acceptable / flaky / down. Charged when the probe set resolves. $0.005 USDC on Base. Preview at /api/x402/x402-sla-probe-preview.",
  params: {
    endpoint: { description: "Paid endpoint URL to probe" },
    probes: { description: "Optional probe count 2-5, default 3" },
  },
  required: ["endpoint"],
  exampleQuery: { endpoint: "https://sipiteno.com/api/x402/x402-catalog-stats", probes: "5" },
  outputSchema: {
    type: "object",
    properties: { p50_ms: { type: "number" }, p95_ms: { type: "number" }, verdict: { type: "string" }, "endpoint": { "type": "string" }, "probes_requested": { "type": "number" }, "probes_ok": { "type": "number" }, "latencies_ms": { "type": "array" }, "jitter_ms": { "type": "number" }, "success_rate": { "type": "number" }, "challenge_price": { "type": "number" } },
    required: ["p50_ms", "p95_ms", "verdict"],
  },
  outputExample: {
    endpoint: "https://seller.com/x", probes_requested: 3, probes_ok: 3,
    latencies_ms: [180, 210, 240], p50_ms: 210, p95_ms: 240, jitter_ms: 60, success_rate: 1.0, challenge_price: 0.003,
    verdict: "stable: 3/3 probes answered, p50 210 ms, p95 240 ms, jitter 60 ms - fine for interactive and batch use",
  },
  validate(q) {
    const p = parsePublicUrl(String(q?.endpoint || ""));
    if (!p.ok) return { ok: false, error: "invalid_endpoint", hint: p.error };
    let n = Number(String(q?.probes ?? 3).trim() || 3);
    if (!Number.isFinite(n) || n < 2 || n > 5) n = 3;
    return { ok: true, value: { endpoint: p.url.href, probes: Math.round(n) } };
  },
  async run(v, { fetch: fetchImpl = fetch } = {}) {
    const _f = wrapFetch(fetchImpl);
    const latencies = [];
    let challengePrice = null;
    let okProbes = 0;
    for (let i = 0; i < v.probes; i++) {
      const t0 = Date.now();
      try {
        const res = await _f(v.endpoint, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, redirect: "manual" });
        const dt = Date.now() - t0;
        if (res.status === 402) {
          okProbes++;
          latencies.push(dt);
          try {
            const body = await res.json();
            const accepts = (body && body.accepts) || [];
            const first = Array.isArray(accepts) ? accepts[0] : null;
            if (first) {
              const raw = first.maxAmountRequired != null ? first.maxAmountRequired : first.amount;
              const n = raw != null ? Number(raw) : null;
              if (n != null && Number.isFinite(n) && n > 0) challengePrice = n / 1e6;
            }
          } catch {}
        } else if (res.status < 500) {
          okProbes++;
          latencies.push(dt);
        }
      } catch {}
    }
    const sorted = [...latencies].sort((a, b) => a - b);
    const pick = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : null);
    const p50 = pick(0.5);
    const p95 = pick(0.95);
    const jitter = sorted.length > 1 ? sorted[sorted.length - 1] - sorted[0] : 0;
    const rate = v.probes ? okProbes / v.probes : 0;
    let verdict;
    if (okProbes === 0) verdict = "down: " + v.probes + "/" + v.probes + " probes failed - the endpoint is not serving x402 challenges right now";
    else if (rate < 1) verdict = "flaky: " + okProbes + "/" + v.probes + " probes answered - expect intermittent failures under load";
    else if (p50 <= 500 && jitter <= 300) verdict = "stable: " + okProbes + "/" + v.probes + " probes answered, p50 " + p50 + " ms, p95 " + p95 + " ms, jitter " + jitter + " ms - fine for interactive and batch use";
    else if (p50 <= 2000) verdict = "acceptable: " + okProbes + "/" + v.probes + " probes answered, p50 " + p50 + " ms, p95 " + p95 + " ms, jitter " + jitter + " ms - fine for batch jobs, tight for interactive";
    else verdict = "slow: p50 " + p50 + " ms with jitter " + jitter + " ms - budget for timeouts on batch jobs";
    return { ok: true, result: {
      endpoint: v.endpoint, probes_requested: v.probes, probes_ok: okProbes,
      latencies_ms: latencies, p50_ms: p50, p95_ms: p95, jitter_ms: jitter, success_rate: rate, challenge_price: challengePrice,
      verdict,
    } };
  },
};
