// x402-deadline-check: can an agent still finish the job? Read a
// deadline, the work left and the pace, and get a yes/no verdict
// with the slack, the latest safe start and the catch-up speed.
// Offline arithmetic, timezoneless ISO timestamps. Send deadline=,
// now= (ISO 8601, optional), remaining_s=, pace_s= (seconds of work
// per second of real time, e.g. 0.25 = a 4x slowdown). $0.002 USDC
// on Base. Preview at /api/x402/x402-deadline-check-preview.

export const deadlineCheckTool = {
  slug: "x402-deadline-check",
  path: "/api/x402/x402-deadline-check",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Deadline Check",
  tags: ["agents", "planning", "scheduling"],
  description:
    "Deadline feasibility check for agent tasks: given a deadline, work remaining and the real pace, get yes/no, slack seconds, the latest safe start and the catch-up speed needed. Offline arithmetic. Send deadline=, now=, remaining_s=, pace_s=. $0.002 USDC on Base. Preview at /api/x402/x402-deadline-check-preview.",
  params: {
    deadline: { description: "ISO 8601 deadline timestamp" },
    now: { description: "ISO 8601 now, optional; when omitted uses server time", example: "2026-12-28T09:00:00Z" },
    remaining_s: { description: "seconds of work left" },
    pace_s: { description: "work-seconds per real second, default 1" },
  },
  required: ["deadline", "remaining_s"],
  exampleQuery: { deadline: "2027-01-15T09:00:00Z", remaining_s: "36000", pace_s: "0.25" },
  outputSchema: { type: "object", properties: { feasible: { type: "boolean" }, "verdict": { "type": "string" }, "deadline": { "type": "string" }, "seconds_left": { "type": "number" }, "time_left_human": { "type": "string" }, "work_remaining_s": { "type": "number" }, "pace_s": { "type": "number" }, "real_seconds_needed": { "type": "number" }, "real_needed_human": { "type": "string" }, "slack_s": { "type": "number" }, "slack_human": { "type": "string" }, "pace_needed_s": { "type": "number" }, "latest_safe_start": { "type": "string" }, "action": { "type": "string" }, "money_note": { "type": "string" } } },
  outputExample: {
      "feasible": true,
      "verdict": "on_track",
      "deadline": "2027-01-15T09:00:00.000Z",
      "seconds_left": 2752846,
      "time_left_human": "764h 40m",
      "work_remaining_s": 36000,
      "pace_s": 0.25,
      "real_seconds_needed": 144000,
      "real_needed_human": "40h 0m",
      "slack_s": 2608846,
      "slack_human": "724h 40m",
      "pace_needed_s": 0.013,
      "latest_safe_start": "2027-01-13T17:00:00.000Z",
      "action": "fits with 724h 40m of slack; start no later than 2027-01-13T17:00:00.000Z",
      "money_note": "on-track tasks should not get extra budget: the slack is 724h 40m, extra parallelism here is waste"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (!q?.deadline) return { ok: false, error: "deadline_required" };
    if (q?.remaining_s === undefined) return { ok: false, error: "remaining_s_required" };
    const dl = Date.parse(q.deadline);
    if (Number.isNaN(dl)) return { ok: false, error: "deadline_not_iso8601" };
    let now = q.now ? Date.parse(q.now) : Date.now();
    if (Number.isNaN(now)) return { ok: false, error: "now_not_iso8601" };
    return { ok: true, value: {
      deadline: dl,
      now,
      remaining_s: Math.max(0, num(q.remaining_s, 0, 0, 31536000000)),
      pace_s: num(q.pace_s, 1, 0.0001, 100000),
    } };
  },
  async run(v) {
    const ms_left = v.deadline - v.now;
    const s_left = Math.max(0, Math.round(ms_left / 1000));
    const real_needed = Math.ceil(v.remaining_s / v.pace_s);
    const slack = s_left - real_needed;
    const feasible = slack >= 0;
    const pace_needed = s_left > 0 ? Math.round((v.remaining_s / s_left) * 1000) / 1000 : Infinity;
    const hur = (s) => s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
    const earliest_start = new Date(v.deadline - real_needed * 1000).toISOString();
    const overdue = s_left === 0;
    return { ok: true, result: {
      feasible,
      verdict: overdue ? "deadline_passed" : feasible ? "on_track" : "at_risk",
      deadline: new Date(v.deadline).toISOString(),
      seconds_left: s_left,
      time_left_human: hur(s_left),
      work_remaining_s: v.remaining_s,
      pace_s: v.pace_s,
      real_seconds_needed: real_needed,
      real_needed_human: hur(real_needed),
      slack_s: slack,
      slack_human: feasible ? hur(slack) : "0s",
      pace_needed_s: overdue ? null : pace_needed,
      latest_safe_start: earliest_start,
      action: overdue
        ? `deadline already passed; renegotiate or deliver partial work now`
        : feasible
          ? `fits with ${hur(slack)} of slack; start no later than ${earliest_start}`
          : `at pace ${(pace_needed / v.pace_s).toFixed(1)}x your current speed you cannot make it; need pace_s>=${pace_needed}, push the deadline or cut scope`,
      money_note: feasible
        ? `on-track tasks should not get extra budget: the slack is ${hur(slack)}, extra parallelism here is waste`
        : `behind-schedule tasks need budget decisions now, not after the deadline slips`,
    } };
  },
};
