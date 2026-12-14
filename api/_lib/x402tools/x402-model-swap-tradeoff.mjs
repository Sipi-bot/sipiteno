// x402-model-swap-tradeoff: what switching a workload from one model to
// another really nets. Prices both monthly bills, prices the quality drop or
// gain as dollars per month, adds the one-time migration cost, then gives net
// monthly saving, breakeven payback months, and verdicts: migrate now /
// migrate / wash / stay. Offline arithmetic. Send requests_per_day=,
// input_tokens=, output_tokens=, current_input_usd_per_mtok=,
// current_output_usd_per_mtok=, new_input_usd_per_mtok=,
// new_output_usd_per_mtok=, quality_delta_pct=, quality_usd_per_pct_month=,
// migration_hours=, hourly_usd=, days_per_month=. $0.002 USDC on Base.
// Preview at /api/x402/x402-model-swap-tradeoff-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;

export const modelSwapTradeoffTool = {
  slug: "x402-model-swap-tradeoff",
  path: "/api/x402/x402-model-swap-tradeoff",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Model Swap Tradeoff",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-model-swap-tradeoff Model swap tradeoff: what moving a workload between models nets. Prices both monthly bills, prices the quality drop or gain per month, adds the one-time migration cost, then net monthly saving, breakeven payback months, verdicts: migrate now / migrate / wash / stay. Send requests_per_day=, input_tokens=, output_tokens=, both models' USD per Mtok prices, quality_delta_pct=, quality_usd_per_pct_month=, migration_hours=, hourly_usd=, days_per_month=. $0.002 on Base.",
  params: {
    requests_per_day: { description: "calls per day, whole number" },
    input_tokens: { description: "input tokens per call, whole number" },
    output_tokens: { description: "output tokens per call, whole number" },
    current_input_usd_per_mtok: { description: "current model input price per 1M tokens, USD" },
    current_output_usd_per_mtok: { description: "current model output price per 1M tokens, USD" },
    new_input_usd_per_mtok: { description: "new model input price per 1M tokens, USD" },
    new_output_usd_per_mtok: { description: "new model output price per 1M tokens, USD" },
    quality_delta_pct: { description: "quality change of the new model vs current, percentage points (negative = worse)" },
    quality_usd_per_pct_month: { description: "what one percentage point of quality costs or earns per month, USD" },
    migration_hours: { description: "one-time migration work: prompt rewrites, eval reruns, regression checks, hours" },
    hourly_usd: { description: "cost of one hour of migration work, USD" },
    days_per_month: { description: "sending days per month, whole number" },
  },
  required: ["requests_per_day", "input_tokens", "output_tokens", "current_input_usd_per_mtok", "current_output_usd_per_mtok", "new_input_usd_per_mtok", "new_output_usd_per_mtok", "quality_delta_pct", "quality_usd_per_pct_month", "migration_hours", "hourly_usd", "days_per_month"],
  exampleQuery: { requests_per_day: "10000", input_tokens: "2000", output_tokens: "600", current_input_usd_per_mtok: "1.2", current_output_usd_per_mtok: "6", new_input_usd_per_mtok: "0.5", new_output_usd_per_mtok: "2.5", quality_delta_pct: "-3", quality_usd_per_pct_month: "200", migration_hours: "40", hourly_usd: "80", days_per_month: "30" },
  outputSchema: { type: "object", properties: { net_monthly_usd: { type: "number" }, "requests_month": { "type": "number" }, "per_call_current_usd": { "type": "number" }, "per_call_new_usd": { "type": "number" }, "bill_current_month_usd": { "type": "number" }, "bill_new_month_usd": { "type": "number" }, "bill_delta_month_usd": { "type": "number" }, "quality_impact_month_usd": { "type": "number" }, "one_time_migration_usd": { "type": "number" }, "breakeven_months": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "requests_month": 300000,
      "per_call_current_usd": 0.006,
      "per_call_new_usd": 0.0025,
      "bill_current_month_usd": 1800,
      "bill_new_month_usd": 750,
      "bill_delta_month_usd": 1050,
      "quality_impact_month_usd": 600,
      "net_monthly_usd": 450,
      "one_time_migration_usd": 3200,
      "breakeven_months": 7.1111,
      "money_note": "300000/mo calls; current $1800/mo vs new $750/mo saves $1050 in tokens; quality drop of 3pp costs $600/mo at $200/pp; net $450/mo; migration $3200 (40h x $80/h), pays back in 7.1111 months",
      "headline": "migrate: saves $450/mo net, but the $3200 migration bill takes 7.1111 months to pay back",
      "action": "schedule the swap for a quiet period; the payback window is safe unless volume or prices move by more than a factor of two, or quality drops another 2.25pp"
    },
  validate(q) {
    const out = {};
    for (const k of ["requests_per_day", "input_tokens", "output_tokens", "current_input_usd_per_mtok", "current_output_usd_per_mtok", "new_input_usd_per_mtok", "new_output_usd_per_mtok", "quality_delta_pct", "quality_usd_per_pct_month", "migration_hours", "hourly_usd", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v)) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.requests_per_day) || out.requests_per_day < 1 || out.requests_per_day > 10000000) return { ok: false, error: "requests_per_day_invalid" };
    if (!Number.isInteger(out.input_tokens) || out.input_tokens < 1 || out.input_tokens > 1000000) return { ok: false, error: "input_tokens_invalid" };
    if (!Number.isInteger(out.output_tokens) || out.output_tokens < 1 || out.output_tokens > 1000000) return { ok: false, error: "output_tokens_invalid" };
    for (const k of ["current_input_usd_per_mtok", "current_output_usd_per_mtok", "new_input_usd_per_mtok", "new_output_usd_per_mtok"]) if (out[k] <= 0) return { ok: false, error: `${k}_invalid` };
    if (out.quality_delta_pct < -100 || out.quality_delta_pct > 100) return { ok: false, error: "quality_delta_pct_invalid" };
    if (out.quality_usd_per_pct_month < 0 || out.quality_usd_per_pct_month > 100000) return { ok: false, error: "quality_usd_per_pct_month_invalid" };
    if (out.migration_hours < 0 || out.migration_hours > 2000) return { ok: false, error: "migration_hours_invalid" };
    if (out.hourly_usd < 0 || out.hourly_usd > 10000) return { ok: false, error: "hourly_usd_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const requestsMonth = v.requests_per_day * v.days_per_month;
    const perCallCurrentUsd = (v.input_tokens * v.current_input_usd_per_mtok + v.output_tokens * v.current_output_usd_per_mtok) / 1e6;
    const perCallNewUsd = (v.input_tokens * v.new_input_usd_per_mtok + v.output_tokens * v.new_output_usd_per_mtok) / 1e6;
    const billCurrentUsd = r4(requestsMonth * perCallCurrentUsd);
    const billNewUsd = r4(requestsMonth * perCallNewUsd);
    const billDeltaUsd = r4(billCurrentUsd - billNewUsd);
    const qualityImpactMonthlyUsd = r4(-v.quality_delta_pct * v.quality_usd_per_pct_month);
    const netMonthlyUsd = r4(billDeltaUsd - qualityImpactMonthlyUsd);
    const oneTimeMigrationUsd = r4(v.migration_hours * v.hourly_usd);
    const breakevenMonths = netMonthlyUsd > 0 ? r4(oneTimeMigrationUsd / netMonthlyUsd) : null;
    let headline, action;
    if (Math.abs(netMonthlyUsd) <= 10) {
      headline = `wash: token savings of $${billDeltaUsd}/mo and quality impact of $${r4(Math.abs(qualityImpactMonthlyUsd))}/mo cancel out, a net $${r4(Math.abs(netMonthlyUsd))}/mo either way`;
      action = `stay put and re-check when either model reprices, your volume doubles, or a fresh eval round moves quality_delta_pct by more than ${r4(Math.max(0.5, Math.abs(netMonthlyUsd) / Math.max(1, v.quality_usd_per_pct_month)))}pp`;
    } else if (netMonthlyUsd < 0 && billDeltaUsd > 0) {
      headline = `stay: the swap saves $${billDeltaUsd}/mo in tokens but the ${r4(-v.quality_delta_pct)}pp quality drop costs $${qualityImpactMonthlyUsd}/mo, a net $${r4(-netMonthlyUsd)}/mo loss`;
      action = `stay on the current model; revisit only if you can renegotiate the new model's price by about $${r4((-netMonthlyUsd) / requestsMonth * 1e6)}/Mtok, cut quality loss below ${r4(billDeltaUsd / v.quality_usd_per_pct_month)}pp, or re-test prompts to close the quality gap`;
    } else if (netMonthlyUsd < 0) {
      headline = `stay: the new model costs $${r4(-billDeltaUsd)}/mo more in tokens before quality is even counted, a net $${r4(-netMonthlyUsd)}/mo loss`;
      action = `stay on the current model; the swap only makes sense if the new model cuts price by $${r4((-netMonthlyUsd) / requestsMonth * 1e6)}/Mtok or brings a capability the current one lacks`;
    } else if (breakevenMonths <= 3) {
      headline = `migrate now: saves $${netMonthlyUsd}/mo net after quality impact, one-time migration $${oneTimeMigrationUsd} pays back in ${breakevenMonths} months`;
      action = `run the swap this week: rewrite prompts, rerun your eval set, watch quality_delta_pct in production for the first ${Math.max(1, Math.ceil(breakevenMonths * 30))} days before sunsetting the old model`;
    } else if (breakevenMonths <= 12) {
      headline = `migrate: saves $${netMonthlyUsd}/mo net, but the $${oneTimeMigrationUsd} migration bill takes ${breakevenMonths} months to pay back`;
      action = `schedule the swap for a quiet period; the payback window is safe unless volume or prices move by more than a factor of two, or quality drops another ${r4(netMonthlyUsd / v.quality_usd_per_pct_month)}pp`;
    } else {
      headline = `wash-to-slow: saves $${netMonthlyUsd}/mo net but $${oneTimeMigrationUsd} of migration work takes ${breakevenMonths} months to pay back`;
      action = `probably stay; a payback this long only makes sense if the current model has rate limits, deprecations or contract risk on top of the money`;
    }
    return { ok: true, result: {
      requests_month: requestsMonth,
      per_call_current_usd: r4(perCallCurrentUsd),
      per_call_new_usd: r4(perCallNewUsd),
      bill_current_month_usd: billCurrentUsd,
      bill_new_month_usd: billNewUsd,
      bill_delta_month_usd: billDeltaUsd,
      quality_impact_month_usd: qualityImpactMonthlyUsd,
      net_monthly_usd: netMonthlyUsd,
      one_time_migration_usd: oneTimeMigrationUsd,
      breakeven_months: breakevenMonths,
      money_note: `${requestsMonth}/mo calls; current $${billCurrentUsd}/mo vs new $${billNewUsd}/mo saves $${billDeltaUsd} in tokens; quality ${v.quality_delta_pct >= 0 ? "gain" : "drop"} of ${r4(Math.abs(v.quality_delta_pct))}pp ${v.quality_delta_pct >= 0 ? "earns" : "costs"} $${r4(Math.abs(qualityImpactMonthlyUsd))}/mo at $${v.quality_usd_per_pct_month}/pp; net $${netMonthlyUsd}/mo; migration $${oneTimeMigrationUsd} (${v.migration_hours}h x $${v.hourly_usd}/h)${breakevenMonths !== null ? `, pays back in ${breakevenMonths} months` : ""}`,
      headline,
      action,
    } };
  },
};
