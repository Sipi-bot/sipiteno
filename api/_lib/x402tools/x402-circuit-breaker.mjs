// x402-circuit-breaker: stop paying into a dead API. Agents that
// keep calling a failing paid endpoint burn budget while the
// outage lasts. This tool reads a small sliding-window of call
// outcomes and returns the breaker state (closed / open /
// half-open) plus the cooldown before the next probe call. Pure
// arithmetic, offline. Send failures=, successes=,
// threshold_pct= (default 50), min_calls= (default 10),
// cooldown_s= (default 30). $0.002 USDC on Base.
// Preview at /api/x402/x402-circuit-breaker-preview.

export const circuitBreakerTool = {
  slug: "x402-circuit-breaker",
  path: "/api/x402/x402-circuit-breaker",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Circuit Breaker",
  tags: ["agents", "reliability", "resilience"],
  description:
    "Circuit-breaker decision for agent call loops: read a sliding window of call outcomes (failures, successes) and get the breaker state (closed / open / half-open), failure rate and the cooldown before the next probe call. Stop paying into a dead API. Offline arithmetic. Send failures=, successes=, threshold_pct=, min_calls=, cooldown_s=. $0.002 USDC on Base. Preview at /api/x402/x402-circuit-breaker-preview.",
  params: {
    failures: { description: "failed calls in window" },
    successes: { description: "successful calls in window" },
    threshold_pct: { description: "trip threshold percent, default 50" },
    min_calls: { description: "minimum calls before deciding, default 10" },
    cooldown_s: { description: "cooldown before probe, default 30" },
  },
  required: ["failures", "successes"],
  exampleQuery: { failures: "7", successes: "3", threshold_pct: "50", min_calls: "10", cooldown_s: "30" },
  outputSchema: { type: "object", properties: { state: { type: "string" }, trip: { type: "boolean" }, "failure_rate_pct": { "type": "number" }, "calls_in_window": { "type": "number" }, "failures": { "type": "number" }, "successes": { "type": "number" }, "threshold_pct": { "type": "number" }, "min_calls": { "type": "number" }, "cooldown_s": { "type": "number" }, "action": { "type": "string" }, "money_note": { "type": "string" } } },
  outputExample: {
      "state": "open",
      "trip": true,
      "failure_rate_pct": 70,
      "calls_in_window": 10,
      "failures": 7,
      "successes": 3,
      "threshold_pct": 50,
      "min_calls": 10,
      "cooldown_s": 30,
      "action": "STOP calling the endpoint for 30s, then send ONE probe call; if it succeeds, close the breaker, if it fails, restart the cooldown",
      "money_note": "every call into an open failure window is a paid call that likely fails; the 30s cooldown caps the burn"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.failures === undefined && q?.successes === undefined) return { ok: false, error: "failures_or_successes_required" };
    return { ok: true, value: {
      failures: Math.max(0, Math.floor(num(q?.failures, 0, 0, 100000000))),
      successes: Math.max(0, Math.floor(num(q?.successes, 0, 0, 100000000))),
      threshold_pct: num(q?.threshold_pct, 50, 1, 100),
      min_calls: Math.max(1, Math.floor(num(q?.min_calls, 10, 1, 1000000))),
      cooldown_s: num(q?.cooldown_s, 30, 1, 86400),
    } };
  },
  async run(v) {
    const total = v.failures + v.successes;
    const rate = total ? Math.round((v.failures / total) * 1000) / 10 : 0;
    const tooFew = total < v.min_calls;
    const trip = !tooFew && rate >= v.threshold_pct;
    const state = trip ? "open" : tooFew ? "closed_warming_up" : "closed";
    return { ok: true, result: {
      state,
      trip,
      failure_rate_pct: rate,
      calls_in_window: total,
      failures: v.failures,
      successes: v.successes,
      threshold_pct: v.threshold_pct,
      min_calls: v.min_calls,
      cooldown_s: v.cooldown_s,
      action: trip
        ? `STOP calling the endpoint for ${v.cooldown_s}s, then send ONE probe call; if it succeeds, close the breaker, if it fails, restart the cooldown`
        : tooFew
          ? `not enough calls to decide (${total}/${v.min_calls}); keep normal pacing and re-check after ${v.min_calls - total} more call(s)`
          : `keep calling at normal pace; failure rate ${rate}% is under your ${v.threshold_pct}% threshold`,
      money_note: trip
        ? `every call into an open failure window is a paid call that likely fails; the ${v.cooldown_s}s cooldown caps the burn`
        : `watch the rate as volume grows: the same percentage on a 10x window trips the breaker`,
    } };
  },
};
