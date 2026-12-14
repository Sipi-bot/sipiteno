// x402-idle-run-cost: the empty-run tax. A scheduled agent pays its
// full context load on every run even when there is nothing to do, so
// a cron with 30 percent empty runs burns 30 percent of the bill on
// runs that produced nothing. This tool prices monthly spend, the
// empty-run waste, savings from event triggers, savings from doubling
// the interval, and verdicts: empty share over 40 percent so switch to
// event triggers, 10 to 40 percent so double the interval first, or
// under 10 percent so the schedule is tight. Offline arithmetic.
// Send runs_per_month=, empty_pct=, tokens_in=, tokens_out=,
// price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at
// /api/x402/x402-idle-run-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const idleRunTool = {
  slug: "x402-idle-run-cost",
  path: "/api/x402/x402-idle-run-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Idle Run Cost",
  tags: ["apis", "economics", "ai-agents"],
  description: "Empty-run tax: a scheduled agent pays its full context load on every run even when there is nothing to do, so a cron with 30 percent empty runs burns 30 percent of the bill on runs that produced nothing. Offline arithmetic, JSON, no API key, free preview endpoint. Send runs_per_month=, empty_pct=, tokens_in=, tokens_out=, price_in_per_M=, price_out_per_M=. $0.002 USDC on Base. Preview at /api/x402/x402-idle-run-cost-preview.",
  params: {
    runs_per_month: { description: "scheduled runs of the agent per month, whole number" },
    empty_pct: { description: "share of runs that found nothing to do, percent" },
    tokens_in: { description: "context tokens loaded per run" },
    tokens_out: { description: "output tokens per run" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
  },
  required: ["runs_per_month", "empty_pct", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M"],
  exampleQuery: { runs_per_month: "2000", empty_pct: "30", tokens_in: "8000", tokens_out: "200", price_in_per_M: "3", price_out_per_M: "15" },
  outputSchema: { type: "object", properties: { empty_waste_usd: { type: "number" }, "monthly_spend_usd": { "type": "number" }, "empty_run_count": { "type": "number" }, "event_trigger_savings_usd": { "type": "number" }, "doubled_interval_savings_usd": { "type": "number" }, "cost_per_run_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "monthly_spend_usd": 54,
      "empty_waste_usd": 16.2,
      "empty_run_count": 600,
      "event_trigger_savings_usd": 16.2,
      "doubled_interval_savings_usd": 8.1,
      "cost_per_run_usd": 0.027,
      "money_note": "2000 runs x $0.027 = $54/mo; 30% empty = 600 runs burning $16.2/mo",
      "headline": "double the interval first: 30% of runs are empty for $16.2/mo, small enough that a schedule tweak beats re-engineering",
      "action": "stretch the cron from every run to every second run: roughly $8.1/mo back with no code change; if the empty share still climbs past 40 percent, move to event triggers for another $16.2/mo"
    },
  validate(q) {
    const out = {};
    for (const k of ["runs_per_month", "empty_pct", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.runs_per_month) || out.runs_per_month < 1) return { ok: false, error: "runs_per_month_invalid" };
    if (out.empty_pct > 100) return { ok: false, error: "empty_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const K = (v.tokens_in * v.price_in_per_M + v.tokens_out * v.price_out_per_M) / 1e6;
    const monthly = v.runs_per_month * K;
    const p = v.empty_pct / 100;
    const emptyRuns = Math.round(v.runs_per_month * p);
    const waste = emptyRuns * K;
    const eventSavings = waste;
    const intervalSavings = waste * 0.5;
    let headline, action;
    if (v.empty_pct > 40) {
      headline = `switch to event triggers: ${v.empty_pct}% of ${v.runs_per_month} monthly runs find nothing to do, burning $${r2(waste)} of the $${r2(monthly)} bill on runs that produced nothing`;
      action = `fire the agent on the signal it actually waits for (a new file, message, or webhook) instead of the clock: this kills all $${r2(eventSavings)}/mo of empty-run spend`;
    } else if (v.empty_pct >= 10) {
      headline = `double the interval first: ${v.empty_pct}% of runs are empty for $${r2(waste)}/mo, small enough that a schedule tweak beats re-engineering`;
      action = `stretch the cron from every run to every second run: roughly $${r2(intervalSavings)}/mo back with no code change; if the empty share still climbs past 40 percent, move to event triggers for another $${r2(eventSavings)}/mo`;
    } else {
      headline = `schedule is tight: only ${v.empty_pct}% of ${v.runs_per_month} runs are empty, costing $${r2(waste)}/mo of the $${r2(monthly)} bill`;
      action = `no change needed; re-check after widening the schedule or adding agents, empty shares usually grow with headcount`;
    }
    return { ok: true, result: {
      monthly_spend_usd: r2(monthly),
      empty_waste_usd: r2(waste),
      empty_run_count: emptyRuns,
      event_trigger_savings_usd: r2(eventSavings),
      doubled_interval_savings_usd: r4(intervalSavings),
      cost_per_run_usd: r4(K),
      money_note: `${v.runs_per_month} runs x $${r4(K)} = $${r2(monthly)}/mo; ${v.empty_pct}% empty = ${emptyRuns} runs burning $${r2(waste)}/mo`,
      headline,
      action,
    } };
  },
};
