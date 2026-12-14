// x402-timeout-advisor: agents call APIs with guesses like
// "30 seconds" and lose. Given typical and slow-call durations,
// it returns a timeout that rarely cuts off working calls, the
// share of calls it would cut, and the wasted budget from being
// too generous. Offline arithmetic. Send typical_s=, slow_s=,
// call_cost=, timeout_s= (optional, to check an existing one).
// $0.002 USDC on Base.
// Preview at /api/x402/x402-timeout-advisor-preview.

export const timeoutAdvisorTool = {
  slug: "x402-timeout-advisor",
  path: "/api/x402/x402-timeout-advisor",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Timeout Advisor",
  tags: ["agents", "reliability", "cost"],
  description:
    "Timeout advisor for agent API calls: given typical and slow-call durations, it recommends a timeout, estimates how many calls it would cut off, and shows the wasted budget from overly generous timeouts. Offline arithmetic. Send typical_s=, slow_s=. $0.002 USDC on Base. Preview at /api/x402/x402-timeout-advisor-preview.",
  params: {
    typical_s: { description: "typical call duration in seconds" },
    slow_s: { description: "slow-call duration in seconds (p99-ish)" },
    call_cost: { description: "cost per call, default 0.002" },
    timeout_s: { description: "existing timeout to check, optional" },
  },
  required: ["typical_s", "slow_s"],
  exampleQuery: { typical_s: "2", slow_s: "25", call_cost: "0.002" },
  outputSchema: { type: "object", properties: { recommended_s: { type: "number" }, "typical_s": { "type": "number" }, "slow_s": { "type": "number" }, "rule": { "type": "string" }, "existing_timeout_s": { "type": ["string", "null"] }, "verdict": { "type": "string" }, "money_note": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "typical_s": 2,
      "slow_s": 25,
      "recommended_s": 37.5,
      "rule": "timeout at 1.5x the slow call: 37.5s",
      "existing_timeout_s": null,
      "verdict": "set timeout to 37.5s",
      "money_note": "a timeout too short fails paid calls you would have gotten; too long burns wall time on calls that never come back",
      "action": "set timeout_s=37.5 and retry once on timeout, not twice"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.typical_s === undefined || q?.slow_s === undefined) return { ok: false, error: "typical_and_slow_required" };
    return { ok: true, value: {
      typical_s: Math.max(0.1, num(q.typical_s, 1, 0.1, 3600)),
      slow_s: Math.max(0.2, num(q.slow_s, 10, 0.2, 86400)),
      call_cost: Math.max(0, num(q?.call_cost, 0.002, 0, 1000)),
      timeout_s: q?.timeout_s !== undefined ? Math.max(0.1, num(q.timeout_s, 1, 0.1, 86400)) : null,
    } };
  },
  async run(v) {
    const recommended = Math.max(1, Math.round(v.slow_s * 1.5 * 10) / 10);
    const cut_if_typical = v.timeout_s !== null && v.timeout_s < v.slow_s;
    const generous_s = v.timeout_s !== null ? Math.max(0, v.timeout_s - recommended) : 0;
    const slow_share = 0.01;
    const cut_pct = v.timeout_s !== null ? Math.round((1 - Math.min(1, v.timeout_s / v.slow_s)) * 100 * (1 - slow_share)) : null;
    const waste_pct = v.timeout_s !== null ? Math.round((generous_s / recommended) * 100) : null;
    return { ok: true, result: {
      typical_s: v.typical_s,
      slow_s: v.slow_s,
      recommended_s: recommended,
      rule: `timeout at 1.5x the slow call: ${recommended}s`,
      existing_timeout_s: v.timeout_s,
      verdict: v.timeout_s === null
        ? `set timeout to ${recommended}s`
        : cut_if_typical
          ? `${v.timeout_s}s is too tight: it cuts slow-but-working calls (suggested ${recommended}s)`
          : waste_pct > 25
            ? `${v.timeout_s}s is generous: about ${generous_s}s of idle wait per stuck call (tighten to ${recommended}s)`
            : `${v.timeout_s}s is fine, close to the ${recommended}s recommendation`,
      money_note: v.timeout_s !== null && generous_s > 0
        ? `a stuck call holds the agent ${generous_s}s longer than needed; at 10 stuck calls an hour that is ${Math.round(generous_s * 10 * 100) / 100}s of wasted agent time`
        : `a timeout too short fails paid calls you would have gotten; too long burns wall time on calls that never come back`,
      action: v.timeout_s === null
        ? `set timeout_s=${recommended} and retry once on timeout, not twice`
        : cut_if_typical
          ? `raise timeout from ${v.timeout_s}s to ${recommended}s`
          : waste_pct > 25
            ? `lower timeout from ${v.timeout_s}s to ${recommended}s`
            : `keep ${v.timeout_s}s`,
    } };
  },
};
