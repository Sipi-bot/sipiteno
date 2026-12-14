// x402-rate-plan: 429-proof pacing plan for agent call loops.
// Agents that fire N calls against a rate-limited API get 429s,
// burn their budget on retries, and stall mid-run. This tool turns
// a call budget + a rate limit into a concrete pacing schedule:
// send interval, batch size per window, number of windows, ETA,
// and an exponential-backoff retry ladder. Pure arithmetic,
// offline. Send budget= total calls (default 100), qps= allowed
// calls per second (default 5), window_s= pacing window seconds
// (default 60), backoff_ms= first retry delay (default 500).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-rate-plan-preview.

export const ratePlanTool = {
  slug: "x402-rate-plan",
  path: "/api/x402/x402-rate-plan",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Rate Plan",
  tags: ["rate-limit", "agents", "pacing"],
  description:
    "429-proof pacing plan for agent call loops: turn a call budget + rate limit into send interval, batch size per window, windows needed, ETA and an exponential-backoff retry ladder. Offline arithmetic. Send budget=, qps=, window_s=, backoff_ms=. $0.002 USDC on Base. Preview at /api/x402/x402-rate-plan-preview.",
  params: {
    budget: { description: "total calls to schedule" },
    qps: { description: "allowed calls per second" },
    window_s: { description: "pacing window seconds, default 60" },
    backoff_ms: { description: "first retry delay ms, default 500" },
  },
  required: [],
  exampleQuery: { budget: "500", qps: "5", window_s: "60", backoff_ms: "500" },
  outputSchema: { type: "object", properties: { interval_ms: { type: "number" }, eta_seconds: { type: "number" }, "budget": { "type": "number" }, "qps": { "type": "number" }, "calls_per_window": { "type": "number" }, "windows_needed": { "type": "number" }, "window_s": { "type": "number" }, "eta_human": { "type": "string" }, "retry_ladder": { "type": "array" }, "note": { "type": "string" }, "budget_note": { "type": "string" } } },
  outputExample: {
      "budget": 500,
      "qps": 5,
      "interval_ms": 200,
      "calls_per_window": 300,
      "windows_needed": 2,
      "window_s": 60,
      "eta_seconds": 100,
      "eta_human": "100s",
      "retry_ladder": [
        {
          "retry": 1,
          "wait_ms": 500,
          "wait_s": 0.5
        },
        {
          "retry": 2,
          "wait_ms": 1000,
          "wait_s": 1
        },
        {
          "retry": 3,
          "wait_ms": 2000,
          "wait_s": 2
        },
        {
          "retry": 4,
          "wait_ms": 4000,
          "wait_s": 4
        }
      ],
      "note": "send one call every 200ms (5/s); 300 calls fit in each 60s window; plan 2 window(s); on a 429 wait 1000ms then double each retry, give up after 4",
      "budget_note": "at this pace a full run of 500 calls takes 1m 40s; reserve 10-15% headroom below the provider cap"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    return { ok: true, value: {
      budget: Math.max(1, Math.floor(num(q?.budget, 100, 1, 100000000))),
      qps: num(q?.qps, 5, 0.1, 10000),
      window_s: num(q?.window_s, 60, 1, 86400),
      backoff_ms: num(q?.backoff_ms, 500, 50, 60000),
    } };
  },
  async run(v) {
    const interval_ms = Math.ceil(1000 / v.qps);
    const per_window = Math.floor(v.window_s * v.qps);
    const windows = Math.ceil(v.budget / per_window);
    const eta_seconds = Math.ceil(v.budget / v.qps);
    const retry_ladder = [0, 1, 2, 3].map(i => {
      const ms = v.backoff_ms * (2 ** i);
      return { retry: i + 1, wait_ms: ms, wait_s: Math.round(ms / 10) / 100 };
    });
    return { ok: true, result: {
      budget: v.budget,
      qps: v.qps,
      interval_ms,
      calls_per_window: per_window,
      windows_needed: windows,
      window_s: v.window_s,
      eta_seconds,
      eta_human: eta_seconds < 120 ? `${eta_seconds}s` : `${Math.floor(eta_seconds / 60)}m ${eta_seconds % 60}s`,
      retry_ladder,
      note: `send one call every ${interval_ms}ms (${v.qps}/s); ${per_window} calls fit in each ${v.window_s}s window; plan ${windows} window(s); on a 429 wait ${retry_ladder[1].wait_ms}ms then double each retry, give up after 4`,
      budget_note: `at this pace a full run of ${v.budget} calls takes ${Math.floor(eta_seconds / 60)}m ${(eta_seconds % 60)}s; reserve 10-15% headroom below the provider cap`,
    } };
  },
};
