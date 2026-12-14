// x402-model-fallback-cost: what the fallback model really costs. Production
// stacks route calls to a cheaper primary model and spill rate-limited or
// degraded calls to a pricier fallback. This tool prices the monthly bill as
// keep-on-primary + spill-to-fallback, shows the fallback premium per call,
// its share of the bill, and verdicts: fallback is the deal / noise / cheap
// insurance / cap the spill. Offline arithmetic. Send calls_per_day=,
// input_tokens=, output_tokens=, primary_input_usd_per_mtok=,
// primary_output_usd_per_mtok=, fallback_input_usd_per_mtok=,
// fallback_output_usd_per_mtok=, spill_rate=, days_per_month=. $0.002 USDC on
// Base. Preview at /api/x402/x402-model-fallback-cost-preview.

const r4 = (x) => Math.round(x * 10000) / 10000;

export const modelFallbackCostTool = {
  slug: "x402-model-fallback-cost",
  path: "/api/x402/x402-model-fallback-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Model Fallback Cost",
  tags: ["apis", "economics", "ai-agents"],
  description:
    "x402-model-fallback-cost Model fallback premium: what spilling rate-limited calls to a pricier fallback model really costs. Prices the monthly bill as keep-on-primary plus spill-to-fallback, the premium per call and its share of the bill; verdicts: fallback is the deal / noise / cheap insurance / cap the spill. Params: calls_per_day, input_tokens, output_tokens, primary and fallback USD per Mtok prices, spill_rate, days_per_month. $0.002 on Base. Preview at the -preview URL.",
  params: {
    calls_per_day: { description: "total calls per day, whole number" },
    input_tokens: { description: "input tokens per call, whole number" },
    output_tokens: { description: "output tokens per call, whole number" },
    primary_input_usd_per_mtok: { description: "primary model input price per 1M tokens, USD" },
    primary_output_usd_per_mtok: { description: "primary model output price per 1M tokens, USD" },
    fallback_input_usd_per_mtok: { description: "fallback model input price per 1M tokens, USD" },
    fallback_output_usd_per_mtok: { description: "fallback model output price per 1M tokens, USD" },
    spill_rate: { description: "fraction of calls that spill to the fallback model, 0-0.9" },
    days_per_month: { description: "sending days per month, whole number" },
  },
  required: ["calls_per_day", "input_tokens", "output_tokens", "primary_input_usd_per_mtok", "primary_output_usd_per_mtok", "fallback_input_usd_per_mtok", "fallback_output_usd_per_mtok", "spill_rate", "days_per_month"],
  exampleQuery: { calls_per_day: "5000", input_tokens: "3000", output_tokens: "500", primary_input_usd_per_mtok: "2.5", primary_output_usd_per_mtok: "10", fallback_input_usd_per_mtok: "6", fallback_output_usd_per_mtok: "30", spill_rate: "0.08", days_per_month: "30" },
  outputSchema: { type: "object", properties: { total_month_usd: { type: "number" }, "calls_month": { "type": "number" }, "spill_calls": { "type": "number" }, "keep_calls": { "type": "number" }, "primary_per_call_usd": { "type": "number" }, "fallback_per_call_usd": { "type": "number" }, "premium_per_call_usd": { "type": "number" }, "premium_pct": { "type": "number" }, "primary_bill_usd": { "type": "number" }, "fallback_bill_usd": { "type": "number" }, "all_primary_month_usd": { "type": "number" }, "premium_month_usd": { "type": "number" }, "premium_share_pct": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } } },
  outputExample: {
      "calls_month": 150000,
      "spill_calls": 12000,
      "keep_calls": 138000,
      "primary_per_call_usd": 0.0125,
      "fallback_per_call_usd": 0.033,
      "premium_per_call_usd": 0.0205,
      "premium_pct": 164,
      "primary_bill_usd": 1725,
      "fallback_bill_usd": 396,
      "total_month_usd": 2121,
      "all_primary_month_usd": 1875,
      "premium_month_usd": 246,
      "premium_share_pct": 11.5983,
      "money_note": "5000 calls x 30 days = 150000 calls/mo; 8% spill = 12000 calls on the fallback at $0.033 per call vs $0.0125 primary; bill $1725 primary + $396 fallback = $2121/mo, a $246/mo premium over all-primary $1875/mo",
      "headline": "cheap insurance: fallback bills 164% more per call but only 8.0% of traffic spills, a $246/mo premium (11.5983% of the $2121 bill) for keeping 92% of calls on the cheaper primary",
      "action": "keep the routing as is, but log spill reasons: if the spill rate climbs past 20% the premium stops being insurance and starts being the bill; alert at that line"
    },
  validate(q) {
    const out = {};
    for (const k of ["calls_per_day", "input_tokens", "output_tokens", "primary_input_usd_per_mtok", "primary_output_usd_per_mtok", "fallback_input_usd_per_mtok", "fallback_output_usd_per_mtok", "spill_rate", "days_per_month"]) {
      if (q?.[k] === undefined) return { ok: false, error: `${k}_required` };
      const v = Number(q[k]);
      if (!Number.isFinite(v) || v < 0) return { ok: false, error: `${k}_invalid` };
      out[k] = v;
    }
    if (!Number.isInteger(out.calls_per_day) || out.calls_per_day < 1) return { ok: false, error: "calls_per_day_invalid" };
    if (!Number.isInteger(out.input_tokens) || out.input_tokens < 1 || out.input_tokens > 1000000) return { ok: false, error: "input_tokens_invalid" };
    if (!Number.isInteger(out.output_tokens) || out.output_tokens < 0 || out.output_tokens > 1000000) return { ok: false, error: "output_tokens_invalid" };
    if (out.primary_input_usd_per_mtok <= 0) return { ok: false, error: "primary_input_usd_per_mtok_invalid" };
    if (out.primary_output_usd_per_mtok <= 0) return { ok: false, error: "primary_output_usd_per_mtok_invalid" };
    if (out.fallback_input_usd_per_mtok <= 0) return { ok: false, error: "fallback_input_usd_per_mtok_invalid" };
    if (out.fallback_output_usd_per_mtok <= 0) return { ok: false, error: "fallback_output_usd_per_mtok_invalid" };
    if (out.spill_rate > 0.9) return { ok: false, error: "spill_rate_invalid" };
    if (!Number.isInteger(out.days_per_month) || out.days_per_month < 1 || out.days_per_month > 31) return { ok: false, error: "days_per_month_invalid" };
    return { ok: true, value: out };
  },
  async run(v) {
    const callsMonth = v.calls_per_day * v.days_per_month;
    const primaryPerCall = (v.input_tokens * v.primary_input_usd_per_mtok + v.output_tokens * v.primary_output_usd_per_mtok) / 1e6;
    const fallbackPerCall = (v.input_tokens * v.fallback_input_usd_per_mtok + v.output_tokens * v.fallback_output_usd_per_mtok) / 1e6;
    const spillCalls = Math.round(callsMonth * v.spill_rate);
    const keepCalls = callsMonth - spillCalls;
    const primaryBillUsd = r4(keepCalls * primaryPerCall);
    const fallbackBillUsd = r4(spillCalls * fallbackPerCall);
    const totalUsd = r4(primaryBillUsd + fallbackBillUsd);
    const allPrimaryUsd = r4(callsMonth * primaryPerCall);
    const premiumPerCall = r4(fallbackPerCall - primaryPerCall);
    const premiumMonthUsd = r4(totalUsd - allPrimaryUsd);
    const premiumPct = r4((fallbackPerCall / primaryPerCall - 1) * 100);
    const premiumSharePct = totalUsd > 0 ? r4((premiumMonthUsd / totalUsd) * 100) : 0;
    let headline, action;
    if (premiumPerCall <= 0) {
      headline = `fallback is the deal: the fallback bills $${r4(fallbackPerCall * 1e6)} per 1M calls vs $${r4(primaryPerCall * 1e6)} on the primary, so every spilled call saves $${r4(-premiumPerCall)} and the mix runs $${totalUsd}/mo vs $${allPrimaryUsd}/mo all-primary`;
      action = `route more traffic to the cheaper model: shifting just 10% more calls saves $${r4(callsMonth * 0.1 * -premiumPerCall)}/mo, but watch the fallback's own rate limits before you make it the default`;
    } else if (premiumMonthUsd < 10) {
      headline = `noise: the fallback premium is $${premiumMonthUsd}/mo ($${totalUsd}/mo total)`;
      action = `under $10/mo the spill policy is not worth tuning; keep whatever routing is simplest and revisit if volume or the premium grows`;
    } else if (premiumPct > 100 && v.spill_rate > 0.2) {
      headline = `cap the spill: fallback bills ${premiumPct}% more per call and ${(v.spill_rate * 100).toFixed(0)}% of traffic spills, adding $${premiumMonthUsd}/mo (${premiumSharePct}% of the $${totalUsd} bill)`;
      action = `fix the cause, not the price: raise primary rate limits, batch or cache to cut call volume, and set a hard cap so fallback spend cannot pass $${r4(allPrimaryUsd * 0.1)}/mo without an alert`;
    } else {
      headline = `cheap insurance: fallback bills ${premiumPct}% more per call but only ${(v.spill_rate * 100).toFixed(1)}% of traffic spills, a $${premiumMonthUsd}/mo premium (${premiumSharePct}% of the $${totalUsd} bill) for keeping ${(100 - v.spill_rate * 100).toFixed(0)}% of calls on the cheaper primary`;
      action = `keep the routing as is, but log spill reasons: if the spill rate climbs past ${(20).toFixed(0)}% the premium stops being insurance and starts being the bill; alert at that line`;
    }
    return { ok: true, result: {
      calls_month: callsMonth,
      spill_calls: spillCalls,
      keep_calls: keepCalls,
      primary_per_call_usd: r4(primaryPerCall),
      fallback_per_call_usd: r4(fallbackPerCall),
      premium_per_call_usd: premiumPerCall,
      premium_pct: premiumPct,
      primary_bill_usd: primaryBillUsd,
      fallback_bill_usd: fallbackBillUsd,
      total_month_usd: totalUsd,
      all_primary_month_usd: allPrimaryUsd,
      premium_month_usd: premiumMonthUsd,
      premium_share_pct: premiumSharePct,
      money_note: `${v.calls_per_day} calls x ${v.days_per_month} days = ${callsMonth} calls/mo; ${(v.spill_rate * 100).toFixed(0)}% spill = ${spillCalls} calls on the fallback at $${r4(fallbackPerCall)} per call vs $${r4(primaryPerCall)} primary; bill $${primaryBillUsd} primary + $${fallbackBillUsd} fallback = $${totalUsd}/mo, a $${premiumMonthUsd}/mo premium over all-primary $${allPrimaryUsd}/mo`,
      headline,
      action,
    } };
  },
};
