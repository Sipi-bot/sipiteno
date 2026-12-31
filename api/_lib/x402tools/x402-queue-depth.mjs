// x402-queue-depth: will your agent job drown in its own queue?
// Using Little's law (queue length = arrival rate x wait time), it
// reads an arrival rate and a service rate and returns whether the
// queue grows forever, the expected wait time, and the safe batch
// size. Pure arithmetic, offline. Send arrival_rate=, service_rate=
// (per second), in_flight= (already queued items, optional).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-queue-depth-preview.

export const queueDepthTool = {
  slug: "x402-queue-depth",
  path: "/api/x402/x402-queue-depth",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Queue Depth",
  tags: ["agents", "throughput", "planning"],
  description:
    "Queue-depth forecast for agent pipelines: read arrival rate vs service rate and get utilization, expected wait time (Little's law), backlog growth and the verdict stable / overloaded / starved. Plan worker counts before you pay for them. Offline arithmetic. Send arrival_rate=, service_rate=, in_flight=. $0.002 USDC on Base. Preview at /api/x402/x402-queue-depth-preview.",
  params: {
    arrival_rate: { description: "items arriving per second" },
    service_rate: { description: "items one worker processes per second" },
    in_flight: { description: "items already queued, optional" },
    workers: { description: "worker count, default 1" },
  },
  required: ["arrival_rate", "service_rate"],
  exampleQuery: { arrival_rate: "5", service_rate: "2", in_flight: "120", workers: "2" },
  outputSchema: { type: "object", properties: { utilization: { type: "number" }, verdict: { type: "string" }, "arrival_rate_per_s": { "type": "number" }, "service_rate_per_s": { "type": "number" }, "workers": { "type": "number" }, "capacity_per_s": { "type": "number" }, "utilization_pct": { "type": "number" }, "expected_gap_s": { "type": "number" }, "backlog_growth_per_s": { "type": "number" }, "in_flight": { "type": "number" }, "drain_seconds": { "type": "number" }, "drain_human": { "type": "string" }, "workers_needed": { "type": "number" }, "action": { "type": "string" }, "money_note": { "type": "string" } } },
  outputExample: {
      "arrival_rate_per_s": 5,
      "service_rate_per_s": 2,
      "workers": 2,
      "capacity_per_s": 4,
      "utilization_pct": 125,
      "verdict": "overloaded",
      "expected_gap_s": 0.2,
      "backlog_growth_per_s": 1,
      "in_flight": 120,
      "drain_seconds": 30,
      "drain_human": "30s",
      "workers_needed": 3,
      "action": "queue grows by 1.0 items/s forever; add 1 worker(s) to reach 3, or slow arrivals",
      "money_note": "an ever-growing queue means paid work sitting unpaid-done; each extra item is a customer waiting, not a cost saved"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.arrival_rate === undefined || q?.service_rate === undefined) return { ok: false, status: 400, error: "arrival_rate_and_service_rate_required" };
    const arrival = Number(q.arrival_rate);
    const service = Number(q.service_rate);
    if (!Number.isFinite(arrival) || arrival < 0 || arrival > 1000000) return { ok: false, status: 400, error: "invalid_arrival_rate" };
    if (!Number.isFinite(service) || service < 0.0001 || service > 1000000) return { ok: false, status: 400, error: "invalid_service_rate" };
    return { ok: true, value: {
      arrival,
      service,
      in_flight: Math.max(0, Math.floor(num(q?.in_flight, 0, 0, 100000000))),
      workers: Math.max(1, Math.floor(num(q?.workers, 1, 1, 10000))),
    } };
  },
  async run(v) {
    const cap = v.service * v.workers;
    const util = Math.round((v.arrival / cap) * 1000) / 10;
    const grow = v.arrival > cap;
    const wait_one = v.arrival > 0 ? Math.round((1 / v.arrival) * 1000) / 1000 : 0;
    const drain_s = Math.ceil(v.in_flight / cap);
    const verdict = util >= 100 ? "overloaded" : util >= 80 ? "near_limit" : util < 10 ? "starved" : "stable";
    const need = Math.ceil(v.arrival / v.service);
    return { ok: true, result: {
      arrival_rate_per_s: v.arrival,
      service_rate_per_s: v.service,
      workers: v.workers,
      capacity_per_s: cap,
      utilization_pct: util,
      verdict,
      expected_gap_s: wait_one,
      backlog_growth_per_s: grow ? Math.round((v.arrival - cap) * 1000) / 1000 : 0,
      in_flight: v.in_flight,
      drain_seconds: v.in_flight ? drain_s : null,
      drain_human: v.in_flight ? (drain_s < 120 ? `${drain_s}s` : `${Math.floor(drain_s / 60)}m ${drain_s % 60}s`) : null,
      workers_needed: need,
      action: grow
        ? `queue grows by ${(v.arrival - cap).toFixed(1)} items/s forever; add ${need - v.workers} worker(s) to reach ${need}, or slow arrivals`
        : util >= 80
          ? `at ${util}% utilization you are one spike from overload; keep ${need}+ workers ready`
          : util < 10
            ? `workers idle ${(100 - util).toFixed(0)}% of the time; cut to 1 worker or raise the batch size`
            : `healthy: arrivals ${v.arrival}/s vs capacity ${cap}/s (${util}%); backlog drains in ${v.in_flight ? (drain_s < 120 ? `${drain_s}s` : `${Math.floor(drain_s / 60)}m ${drain_s % 60}s`) : "0s"}`,
      money_note: grow
        ? `an ever-growing queue means paid work sitting unpaid-done; each extra item is a customer waiting, not a cost saved`
        : `draining ${v.in_flight} items costs about ${Math.ceil(v.in_flight * wait_one)}s of worker time at this pace`,
    } };
  },
};
