// x402-poll-interval: agents that wait for long jobs poll the
// status endpoint far too often and pay for empty checks. This
// tool picks the cadence: expected job duration, per-check cost
// and how late a result may be found. It returns the poll
// interval, the expected number of checks and the cost of the
// whole wait, plus the cost of naive 5-second polling for
// contrast. Offline arithmetic. Send job_s=, check_cost=,
// max_late_s=, naive_s=.
// $0.002 USDC on Base.
// Preview at /api/x402/x402-poll-interval-preview.

export const pollIntervalTool = {
  slug: "x402-poll-interval",
  path: "/api/x402/x402-poll-interval",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Poll Interval",
  tags: ["agents", "cost", "scheduling"],
  description:
    "Optimal polling cadence for agent jobs waiting on long tasks: expected job duration and per-check cost give the poll interval, expected checks, and total wait cost, contrasted with naive fixed polling. Offline arithmetic. Send job_s=, check_cost=, max_late_s=. $0.002 USDC on Base. Preview at /api/x402/x402-poll-interval-preview.",
  params: {
    job_s: { description: "expected job duration in seconds" },
    check_cost: { description: "cost per status check (currency units), default 0.002" },
    max_late_s: { description: "acceptable detection delay after job finish, default 10% of job_s" },
    naive_s: { description: "naive poll interval to compare against, default 5s" },
  },
  required: ["job_s"],
  exampleQuery: { job_s: "1800", check_cost: "0.002", max_late_s: "60", naive_s: "5" },
  outputSchema: { type: "object", properties: { poll_interval_s: { type: "number" }, "job_s": { "type": "number" }, "max_late_s": { "type": "number" }, "expected_checks": { "type": "number" }, "expected_wait_cost": { "type": "number" }, "naive_interval_s": { "type": "number" }, "naive_checks": { "type": "number" }, "naive_wait_cost": { "type": "number" }, "saved_cost": { "type": "number" }, "saved_pct": { "type": "number" }, "action": { "type": "string" }, "money_note": { "type": "string" } } },
  outputExample: {
      "job_s": 1800,
      "poll_interval_s": 60,
      "max_late_s": 60,
      "expected_checks": 30,
      "expected_wait_cost": 0.06,
      "naive_interval_s": 5,
      "naive_checks": 360,
      "naive_wait_cost": 0.72,
      "saved_cost": 0.66,
      "saved_pct": 92,
      "action": "poll every 60s while the job runs: about 30 checks, roughly 0.06 in check fees, and the result is found within 60s of finishing",
      "money_note": "at 5s polling the same wait costs 0.72 across 360 empty checks; the 60s plan saves 0.66 (92%) for the same job"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.job_s === undefined) return { ok: false, error: "job_s_required" };
    return { ok: true, value: {
      job_s: Math.max(1, num(q.job_s, 1, 1, 2592000)),
      check_cost: Math.max(0, num(q?.check_cost, 0.002, 0, 1000)),
      max_late_s: Math.max(1, num(q?.max_late_s, 0, 1, 86400)),
      naive_s: Math.max(1, num(q?.naive_s, 5, 1, 3600)),
    } };
  },
  async run(v) {
    const interval = Math.max(1, Math.min(v.max_late_s, Math.max(2, Math.round(v.job_s / 20))));
    const checks = Math.max(1, Math.round(v.job_s / interval));
    const cost = Math.round(checks * v.check_cost * 100000) / 100000;
    const naive_checks = Math.max(1, Math.round(v.job_s / v.naive_s));
    const naive_cost = Math.round(naive_checks * v.check_cost * 100000) / 100000;
    const saved = Math.round((naive_cost - cost) * 100000) / 100000;
    return { ok: true, result: {
      job_s: v.job_s,
      poll_interval_s: interval,
      max_late_s: v.max_late_s || Math.round(v.job_s / 10),
      expected_checks: checks,
      expected_wait_cost: cost,
      naive_interval_s: v.naive_s,
      naive_checks,
      naive_wait_cost: naive_cost,
      saved_cost: saved,
      saved_pct: naive_cost > 0 ? Math.round((saved / naive_cost) * 100) : 0,
      action: `poll every ${interval}s while the job runs: about ${checks} checks, roughly ${cost} in check fees, and the result is found within ${interval}s of finishing`,
      money_note: `at ${v.naive_s}s polling the same wait costs ${naive_cost} across ${naive_checks} empty checks; the ${interval}s plan saves ${saved} (${naive_cost > 0 ? Math.round((saved / naive_cost) * 100) : 0}%) for the same job`,
    } };
  },
};
