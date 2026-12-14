// x402-token-latency-budget: what waiting on a slow cheap model really costs
// versus a fast expensive one. Prices the monthly wait hours and the bill for
// each model, the premium you pay for speed, the breakeven hourly value of
// your time, and verdicts: fast pays for itself / wash / slow wins. Offline
// arithmetic. Send responses_per_day=, input_tokens=, output_tokens=,
// slow_input_usd_per_mtok=, slow_output_usd_per_mtok=,
// fast_input_usd_per_mtok=, fast_output_usd_per_mtok=, slow_tokens_per_sec=,
// fast_tokens_per_sec=, hourly_usd=, days_per_month=. $0.002 USDC on Base.
// Preview at /api/x402/x402-token-latency-budget-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;

export const tokenLatencyBudgetTool = {
  slug: "x402-token-latency-budget",
  path: "/api/x402/x402-token-latency-budget",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Token Latency Budget",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-token-latency-budget Token latency budget: what waiting on a slow cheap model really costs versus a fast expensive one. Prices monthly wait hours and the bill for each, the premium for speed, the breakeven hourly value of time, verdicts: fast pays for itself / wash / slow wins. Send responses_per_day=, input_tokens=, output_tokens=, slow and fast USD per Mtok prices, slow and fast tokens per second, hourly_usd=, days_per_month=. $0.002 on Base. Preview at the -preview URL.",
  params: {
    responses_per_day: { description: "streamed responses per day, whole number" },
    input_tokens: { description: "input tokens per response, whole number" },
    output_tokens: { description: "streamed output tokens per response, whole number" },
    slow_input_usd_per_mtok: { description: "slow model input price per 1M tokens, USD" },
    slow_output_usd_per_mtok: { description: "slow model output price per 1M tokens, USD" },
    fast_input_usd_per_mtok: { description: "fast model input price per 1M tokens, USD" },
    fast_output_usd_per_mtok: { description: "fast model output price per 1M tokens, USD" },
    slow_tokens_per_sec: { description: "slow model streaming speed, output tokens per second" },
    fast_tokens_per_sec: { description: "fast model streaming speed, output tokens per second" },
    hourly_usd: { description: "value of one hour of waiting, USD (your time or agent wall-clock cost)" },
    days_per_month: { description: "sending days per month, whole number" },
  },
  required: ["responses_per_day", "input_tokens", "output_tokens", "slow_input_usd_per_mtok", "slow_output_usd_per_mtok", "fast_input_usd_per_mtok", "fast_output_usd_per_mtok", "slow_tokens_per_sec", "fast_tokens_per_sec", "hourly_usd", "days_per_month"],
  exampleQuery: { responses_per_day: "5000", input_tokens: "3000", output_tokens: "800", slow_input_usd_per_mtok: "0.6", slow_output_usd_per_mtok: "2.2", fast_input_usd_per_mtok: "2.5", fast_output_usd_per_mtok: "10", slow_tokens_per_sec: "25", fast_tokens_per_sec: "150", hourly_usd: "25", days_per_month: "30" },
  outputSchema: { type: "object", properties: { total_slow_month_usd: { type: "number" }, "responses_month": { "type": "number" }, "slow_seconds_per_response": { "type": "number" }, "fast_seconds_per_response": { "type": "number" }, "wait_hours_slow_month": { "type": "number" }, "wait_hours_fast_month": { "type": "number" }, "hours_saved_month": { "type": "number" }, "bill_slow_month_usd": { "type": "number" }, "bill_fast_month_usd": { "type": "number" }, "speed_premium_month_usd": { "type": "number" }, "wait_cost_slow_month_usd": { "type": "number" }, "wait_cost_fast_month_usd": { "type": "number" }, "total_fast_month_usd": { "type": "number" }, "delta_month_usd": { "type": "number" }, "wait_saved_month_usd": { "type": "number" }, "breakeven_hourly_usd": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "responses_month": 150000,
      "slow_seconds_per_response": 32,
      "fast_seconds_per_response": 5.3333,
      "wait_hours_slow_month": 1333.3333,
      "wait_hours_fast_month": 222.2222,
      "hours_saved_month": 1111.1111,
      "bill_slow_month_usd": 534,
      "bill_fast_month_usd": 2325,
      "speed_premium_month_usd": 1791,
      "wait_cost_slow_month_usd": 33333.3325,
      "wait_cost_fast_month_usd": 5555.555,
      "total_slow_month_usd": 33867.3325,
      "total_fast_month_usd": 7880.555,
      "delta_month_usd": 25986.7775,
      "wait_saved_month_usd": 27777.7775,
      "breakeven_hourly_usd": 1.6119,
      "money_note": "5000 responses x 30 days = 150000/mo; slow at 32s per response costs $534/mo plus $33333.3325/mo of waiting, fast at 5.3333s costs $2325/mo plus $5555.555/mo; switching saves 1111.1111 wait hours ($27777.7775) but adds $1791 of token premium, breakeven at $1.6119/h",
      "headline": "fast pays for itself: switching costs $1791/mo more in tokens but saves $27777.7775/mo of waiting, a net $25986.7775/mo saving at $25/h",
      "action": "move traffic to the fast model now; it stops being a win if your time value drops below $1.6119/h, the point where the $1791/mo premium outweighs the 1111.1111 saved wait hours"
    },
  validate(q) {
    const out = {};
    for (const k of ["responses_per_day", "input_tokens", "output_tokens", "slow_input_usd_per_mtok", "slow_output_usd_per_mtok", "fast_input_usd_per_mtok", "fast_output_usd_per_mtok", "slow_tokens_per_sec", "fast_tokens_per_sec", "hourly_usd", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.responses_per_day) || out.responses_per_day < 1) return { ok: false, error: "responses_per_day_invalid" };
    if (!Number.isInteger(out.input_tokens) || out.input_tokens < 1 || out.input_tokens > 1000000) return { ok: false, error: "input_tokens_invalid" };
    if (!Number.isInteger(out.output_tokens) || out.output_tokens < 1 || out.output_tokens > 1000000) return { ok: false, error: "output_tokens_invalid" };
    if (out.slow_input_usd_per_mtok <= 0) return { ok: false, error: "slow_input_usd_per_mtok_invalid" };
    if (out.slow_output_usd_per_mtok <= 0) return { ok: false, error: "slow_output_usd_per_mtok_invalid" };
    if (out.fast_input_usd_per_mtok <= 0) return { ok: false, error: "fast_input_usd_per_mtok_invalid" };
    if (out.fast_output_usd_per_mtok <= 0) return { ok: false, error: "fast_output_usd_per_mtok_invalid" };
    if (out.slow_tokens_per_sec <= 0 || out.slow_tokens_per_sec > 10000) return { ok: false, error: "slow_tokens_per_sec_invalid" };
    if (out.fast_tokens_per_sec <= 0 || out.fast_tokens_per_sec > 10000) return { ok: false, error: "fast_tokens_per_sec_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const responsesMonth = v.responses_per_day * v.days_per_month;
    const slowPerCallUsd = (v.input_tokens * v.slow_input_usd_per_mtok + v.output_tokens * v.slow_output_usd_per_mtok) / 1e6;
    const fastPerCallUsd = (v.input_tokens * v.fast_input_usd_per_mtok + v.output_tokens * v.fast_output_usd_per_mtok) / 1e6;
    const billSlowUsd = r4(responsesMonth * slowPerCallUsd);
    const billFastUsd = r4(responsesMonth * fastPerCallUsd);
    const speedPremiumUsd = r4(billFastUsd - billSlowUsd);
    const slowSeconds = v.output_tokens / v.slow_tokens_per_sec;
    const fastSeconds = v.output_tokens / v.fast_tokens_per_sec;
    const waitHoursSlow = r4((responsesMonth * slowSeconds) / 3600);
    const waitHoursFast = r4((responsesMonth * fastSeconds) / 3600);
    const hoursSaved = r4(waitHoursSlow - waitHoursFast);
    const waitCostSlowUsd = r4(waitHoursSlow * v.hourly_usd);
    const waitCostFastUsd = r4(waitHoursFast * v.hourly_usd);
    const totalSlowUsd = r4(billSlowUsd + waitCostSlowUsd);
    const totalFastUsd = r4(billFastUsd + waitCostFastUsd);
    const deltaUsd = r4(totalSlowUsd - totalFastUsd);
    const waitSavedUsd = r4(hoursSaved * v.hourly_usd);
    const breakevenHourlyUsd = hoursSaved > 0 ? r4(speedPremiumUsd / hoursSaved) : null;
    let headline, action;
    if (hoursSaved <= 0) {
      headline = `slow wins on speed too: the slow model streams at ${r4(v.slow_tokens_per_sec)} tok/s against ${r4(v.fast_tokens_per_sec)} for the fast one, so there is no wait to save`;
      action = `pick the cheaper bill: $${billSlowUsd} vs $${billFastUsd} per month, and revisit only if the slow model's rate limits start queueing your traffic`;
    } else if (deltaUsd > 0 && deltaUsd >= 10) {
      headline = `fast pays for itself: switching costs $${speedPremiumUsd}/mo more in tokens but saves $${waitSavedUsd}/mo of waiting, a net $${deltaUsd}/mo saving at $${v.hourly_usd}/h`;
      action = `move traffic to the fast model now; it stops being a win if your time value drops below $${breakevenHourlyUsd}/h, the point where the $${speedPremiumUsd}/mo premium outweighs the ${hoursSaved} saved wait hours`;
    } else if (deltaUsd > 0) {
      headline = `wash: the fast model costs $${speedPremiumUsd}/mo more in tokens but saves $${waitSavedUsd}/mo of waiting, a net $${deltaUsd}/mo saving for speed at $${v.hourly_usd}/h`;
      action = `too close to matter; keep whichever routing is simpler and re-check if volume, prices or your hourly value move by more than a factor of two`;
    } else if (deltaUsd < 0 && r4(-deltaUsd) >= 10) {
      headline = `slow wins: waiting on ${r4(slowSeconds)}s responses costs $${waitCostSlowUsd}/mo of time, but switching adds $${speedPremiumUsd}/mo of token premium, a net $${r4(-deltaUsd)}/mo cost for fast`;
      action = `stay on the slow model; the fast model only breaks even above $${breakevenHourlyUsd}/h of time value, so cut latency with batching, streaming-to-user or caching instead of a pricier model`;
    } else {
      headline = `wash: the fast model costs $${speedPremiumUsd}/mo more in tokens but saves $${waitSavedUsd}/mo of waiting, a net $${r4(Math.abs(deltaUsd))}/mo difference either way at $${v.hourly_usd}/h`;
      action = `too close to matter; keep whichever routing is simpler and re-check if volume, prices or your hourly value move by more than a factor of two`;
    }
    return { ok: true, result: {
      responses_month: responsesMonth,
      slow_seconds_per_response: r4(slowSeconds),
      fast_seconds_per_response: r4(fastSeconds),
      wait_hours_slow_month: waitHoursSlow,
      wait_hours_fast_month: waitHoursFast,
      hours_saved_month: hoursSaved,
      bill_slow_month_usd: billSlowUsd,
      bill_fast_month_usd: billFastUsd,
      speed_premium_month_usd: speedPremiumUsd,
      wait_cost_slow_month_usd: waitCostSlowUsd,
      wait_cost_fast_month_usd: waitCostFastUsd,
      total_slow_month_usd: totalSlowUsd,
      total_fast_month_usd: totalFastUsd,
      delta_month_usd: deltaUsd,
      wait_saved_month_usd: waitSavedUsd,
      breakeven_hourly_usd: breakevenHourlyUsd,
      money_note: `${v.responses_per_day} responses x ${v.days_per_month} days = ${responsesMonth}/mo; slow at ${r4(slowSeconds)}s per response costs $${billSlowUsd}/mo plus $${waitCostSlowUsd}/mo of waiting, fast at ${r4(fastSeconds)}s costs $${billFastUsd}/mo plus $${waitCostFastUsd}/mo; switching saves ${hoursSaved} wait hours ($${waitSavedUsd}) but adds $${speedPremiumUsd} of token premium, breakeven at $${breakevenHourlyUsd}/h`,
      headline,
      action,
    } };
  },
};
