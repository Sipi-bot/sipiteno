// x402-agent-retry-cost: agent loops retry failed tool calls, and every
// retry burns a full input+output bill for a call that never succeeded.
// At an 8 percent failure rate with 3 retries, a fifth of your spend goes
// to nothing. Nobody in the niche prices retry waste. This tool prices
// wasted spend per month, the effective cost per SUCCESSFUL call, a
// one-retry policy scenario, and verdicts: failures are noise (keep),
// 2 to 8 percent (fix the retry policy and save), or 8 percent plus (fix
// the root cause, retries are a band-aid). Offline arithmetic. Send
// calls_per_month=, tokens_in=, tokens_out=, price_in_per_M=,
// price_out_per_M=, failure_rate_pct=, retries_per_failure=. $0.002 USDC
// on Base. Preview at /api/x402/x402-agent-retry-cost-preview.

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const retryCostTool = {
  slug: "x402-agent-retry-cost",
  path: "/api/x402/x402-agent-retry-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Retry Cost",
  tags: ["apis", "economics", "reliability"],
  description: "Retry waste in agent loops: every failed tool call that gets retried burns a full input and output bill for nothing. Offline arithmetic, JSON, no API key, free preview endpoint. Send calls_per_month=, tokens_in=, tokens_out=, price_in_per_M=, price_out_per_M=, failure_rate_pct=, retries_per_failure=. $0.002 USDC on Base. Preview at /api/x402/x402-agent-retry-cost-preview.",
  params: {
    calls_per_month: { description: "tool calls attempted per month, whole number, 1 or more" },
    tokens_in: { description: "input tokens per call attempt" },
    tokens_out: { description: "output tokens per call attempt" },
    price_in_per_M: { description: "model input price per 1M tokens, USD" },
    price_out_per_M: { description: "model output price per 1M tokens, USD" },
    failure_rate_pct: { description: "share of calls that fail and get retried, percent" },
    retries_per_failure: { description: "retries per failed call, whole number, 0 or more" },
  },
  required: ["calls_per_month", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M", "failure_rate_pct", "retries_per_failure"],
  exampleQuery: { calls_per_month: "200000", tokens_in: "4000", tokens_out: "500", price_in_per_M: "3", price_out_per_M: "15", failure_rate_pct: "8", retries_per_failure: "3" },
  outputSchema: { type: "object", properties: { wasted_monthly_usd: { type: "number" }, "attempt_cost_usd": { "type": "number" }, "clean_monthly_usd": { "type": "number" }, "waste_share_pct": { "type": "number" }, "cost_per_successful_call_usd": { "type": "number" }, "one_retry_wasted_monthly_usd": { "type": "number" }, "savings_one_retry_monthly_usd": { "type": "number" }, "savings_one_retry_annual_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "attempt_cost_usd": 0.0195,
      "wasted_monthly_usd": 936,
      "clean_monthly_usd": 3900,
      "waste_share_pct": 19.4,
      "cost_per_successful_call_usd": 0.0263,
      "one_retry_wasted_monthly_usd": 312,
      "savings_one_retry_monthly_usd": 624,
      "savings_one_retry_annual_usd": 7488,
      "money_note": "8% failures x 3 retries waste $936/mo; capping at 1 retry saves $624/mo (66.7% of waste)",
      "headline": "fix the retry policy: a 8% failure rate with 3 retries wastes $936/mo (clean spend is $3900), and each successful call really costs $0.0263 instead of $0.0195",
      "action": "cap retries at 1 for idempotent calls and save $624/mo (66.7% of the waste): add a timeout budget per retry, and pass the failure context back to the model so it can fix the request instead of resending it"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_month", "tokens_in", "tokens_out", "price_in_per_M", "price_out_per_M", "failure_rate_pct", "retries_per_failure"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_month) || out.calls_per_month < 1) return { ok: false, error: "calls_per_month_invalid" };
    if (!Number.isInteger(out.retries_per_failure)) return { ok: false, error: "retries_per_failure_invalid" };
    if (out.failure_rate_pct > 100) return { ok: false, error: "failure_rate_pct_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const attemptCost = (v.tokens_in * v.price_in_per_M + v.tokens_out * v.price_out_per_M) / 1e6;
    const f = v.failure_rate_pct / 100;
    const r = v.retries_per_failure;
    const wastedMonthly = r2(v.calls_per_month * f * r * attemptCost);
    const cleanMonthly = r2(v.calls_per_month * attemptCost);
    const costPerSuccess = attemptCost * (1 + f * r) / Math.max(1 - f, 0.001);
    // one-retry policy: retries capped at 1
    const r1 = Math.min(r, 1);
    const wasted1 = r2(v.calls_per_month * f * r1 * attemptCost);
    const savings = r2(wastedMonthly - wasted1);
    const savingsPct = wastedMonthly > 0 ? Math.round((savings / wastedMonthly) * 1000) / 10 : 0;
    let headline, action;
    if (f < 0.02) {
      headline = `failures are noise: a ${v.failure_rate_pct}% failure rate wastes $${wastedMonthly}/mo across ${v.calls_per_month} calls, and your effective cost per successful call is $${r4(costPerSuccess)} vs $${r4(attemptCost)} clean`;
      action = "keep the retry policy as is, check this math again if the failure rate doubles";
    } else if (f <= 0.08) {
      headline = `fix the retry policy: a ${v.failure_rate_pct}% failure rate with ${r} retries wastes $${wastedMonthly}/mo (clean spend is $${cleanMonthly}), and each successful call really costs $${r4(costPerSuccess)} instead of $${r4(attemptCost)}`;
      action = `cap retries at 1 for idempotent calls and save $${savings}/mo (${savingsPct}% of the waste): add a timeout budget per retry, and pass the failure context back to the model so it can fix the request instead of resending it`;
    } else {
      headline = `fix the root cause: a ${v.failure_rate_pct}% failure rate means retries are a band-aid burning $${wastedMonthly}/mo on calls that never succeed, and your effective cost per successful call is $${r4(costPerSuccess)}, ${Math.round((costPerSuccess / attemptCost) * 10) / 10}x the clean price`;
      action = `stop resending the same request: log the failure reasons, fix timeouts or the tool contract first, and cap retries at 1 meanwhile to save $${savings}/mo right away`;
    }
    return { ok: true, result: {
      attempt_cost_usd: r4(attemptCost),
      wasted_monthly_usd: wastedMonthly,
      clean_monthly_usd: cleanMonthly,
      waste_share_pct: cleanMonthly + wastedMonthly > 0 ? Math.round((wastedMonthly / (cleanMonthly + wastedMonthly)) * 1000) / 10 : 0,
      cost_per_successful_call_usd: r4(costPerSuccess),
      one_retry_wasted_monthly_usd: wasted1,
      savings_one_retry_monthly_usd: savings,
      savings_one_retry_annual_usd: r2(savings * 12),
      money_note: `${v.failure_rate_pct}% failures x ${r} retries waste $${wastedMonthly}/mo; capping at 1 retry saves $${savings}/mo (${savingsPct}% of waste)`,
      headline,
      action,
    } };
  },
};
