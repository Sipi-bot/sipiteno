// x402-idempotency-key: a retried paid call without an
// idempotency key charges twice for one job. This tool builds
// the key format an agent should use and estimates the money
// saved by sending it. Offline arithmetic. Send ops_per_day=,
// failure_rate= (0..1), call_cost=, retry_rate= (optional, how
// often a failure triggers a blind retry, default 1).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-idempotency-key-preview.

export const idempotencyKeyTool = {
  slug: "x402-idempotency-key",
  path: "/api/x402/x402-idempotency-key",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Idempotency Key",
  tags: ["agents", "payments", "cost"],
  description:
    "Idempotency-key advisor for paid agent calls: builds the key format that stops double charges on retries and estimates the money wasted without one. Offline arithmetic. Send ops_per_day=, failure_rate= (0..1), call_cost=. $0.002 USDC on Base. Preview at /api/x402/x402-idempotency-key-preview.",
  params: {
    ops_per_day: { description: "paid operations per day" },
    failure_rate: { description: "share of calls that need a retry, 0..1" },
    call_cost: { description: "cost per paid call, default 0.002" },
    retry_rate: { description: "share of failures that trigger a blind retry, 0..1, default 1" },
  },
  required: ["ops_per_day", "failure_rate"],
  exampleQuery: { ops_per_day: "500", failure_rate: "0.05", call_cost: "0.002" },
  outputSchema: { type: "object", properties: { key_format: { type: "string" }, "ops_per_day": { "type": "number" }, "failure_rate": { "type": "number" }, "key_rule": { "type": "string" }, "double_charges_per_day": { "type": "number" }, "wasted_per_day": { "type": "number" }, "wasted_per_month": { "type": "number" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "ops_per_day": 500,
      "failure_rate": 0.05,
      "key_format": "job-<id>-attempt-<n>",
      "key_rule": "one key per logical job, not per attempt: pass the same key on retry and the server returns the first result instead of charging again",
      "double_charges_per_day": 25,
      "wasted_per_day": 0.05,
      "wasted_per_month": 1.5,
      "money_note": "at 500 ops/day with 5% retries, no idempotency key means about 25 double charges a day, roughly 1.5 a month",
      "action": "send header \"Idempotency-Key: job-<job-id>\" on every paid call and its retries; on 409 or a stored-result response, do not re-send"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.ops_per_day === undefined || q?.failure_rate === undefined) return { ok: false, error: "ops_and_failure_required" };
    return { ok: true, value: {
      ops_per_day: Math.max(1, num(q.ops_per_day, 1, 1, 10000000)),
      failure_rate: Math.min(1, Math.max(0, num(q.failure_rate, 0.05, 0, 1))),
      call_cost: Math.max(0, num(q?.call_cost, 0.002, 0, 1000)),
      retry_rate: Math.min(1, Math.max(0, num(q?.retry_rate, 1, 0, 1))),
    } };
  },
  async run(v) {
    const daily_double = Math.round(v.ops_per_day * v.failure_rate * v.retry_rate);
    const daily_waste = Math.round(daily_double * v.call_cost * 100000) / 100000;
    const monthly = Math.round(daily_waste * 30 * 100000) / 100000;
    return { ok: true, result: {
      ops_per_day: v.ops_per_day,
      failure_rate: v.failure_rate,
      key_format: "job-<id>-attempt-<n>",
      key_rule: "one key per logical job, not per attempt: pass the same key on retry and the server returns the first result instead of charging again",
      double_charges_per_day: daily_double,
      wasted_per_day: daily_waste,
      wasted_per_month: monthly,
      money_note: `at ${v.ops_per_day} ops/day with ${Math.round(v.failure_rate * 100)}% retries, no idempotency key means about ${daily_double} double charges a day, roughly ${monthly} a month`,
      action: `send header "Idempotency-Key: job-<job-id>" on every paid call and its retries; on 409 or a stored-result response, do not re-send`,
    } };
  },
};
