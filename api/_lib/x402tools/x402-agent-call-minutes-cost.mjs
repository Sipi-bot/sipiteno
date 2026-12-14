// x402-agent-call-minutes-cost: Twilio/ElevenLabs-bill-shock analog for
// agentic economy - what do call agents cost per minute and per resolved
// call? Minutes x per-minute rate + platform fee against resolved-call value,
// with negotiate_minutes / optimize_prompts / minutes_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function callMinutesCost(v) {
  const call_cost_usd = round2(v.minutes_per_month * v.per_minute_usd);
  const total_monthly_usd = round2(call_cost_usd + v.platform_monthly_usd);
  const per_resolved_call_usd = v.calls_resolved > 0 ? round2(total_monthly_usd / v.calls_resolved) : null;
  const roi_multiple = v.calls_resolved > 0 && v.value_per_resolved_call_usd > 0 ? round2(v.value_per_resolved_call_usd / (total_monthly_usd / v.calls_resolved)) : null;
  let verdict;
  if (total_monthly_usd > 2000) verdict = "negotiate_minutes";
  else if (total_monthly_usd > 300) verdict = "optimize_prompts";
  else verdict = "minutes_healthy";
  const copy = {
    negotiate_minutes: {
      money_note: "call agents: the minutes bill passed two thousand - you have committed-use volume pricing leverage now",
      action: "take the exact monthly minute count to the vendor and negotiate tiered or committed pricing",
    },
    optimize_prompts: {
      money_note: "call agents: hundreds per month in minutes - long-winded prompts and missed handoffs are the cheap fix",
      action: "cut prompt padding and fix the transfer path so fewer calls run long before resolving",
    },
    minutes_healthy: {
      money_note: "call agents: the minutes bill is pocket change at this volume - not worth engineering time",
      action: "no action needed; re-check after any rollout that multiplies call volume",
    },
  };
  const headline = roi_multiple === null
    ? `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month for ${v.minutes_per_month} minutes`
    : `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month, ${per_resolved_call_usd.toFixed(2)} USD/resolved call, value ${roi_multiple.toFixed(2)}x`;
  return {
    call_cost_usd,
    total_monthly_usd,
    per_resolved_call_usd,
    roi_multiple,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const callMinutesCostTool = {
  slug: "x402-agent-call-minutes-cost",
  path: "/api/x402/x402-agent-call-minutes-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Call Minutes Cost",
  tags: ["agent-tools", "infra", "cost"],
  description:
    "x402-agent-call-minutes-cost: what do call agents cost per minute and per resolved call? Minutes x per-minute rate + platform fee, scored against resolved-call value, returning negotiate_minutes / optimize_prompts / minutes_healthy with ROI multiple. Params: minutes_per_month=, per_minute_usd= (required), platform_monthly_usd=, calls_resolved=, value_per_resolved_call_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    minutes_per_month: { description: "Call Minutes per month, required" },
    per_minute_usd: { description: "price per call minute, required" },
    platform_monthly_usd: { description: "call platform monthly fee, default 0" },
    calls_resolved: { description: "calls successfully resolved per month, default 0" },
    value_per_resolved_call_usd: { description: "revenue value of one resolved call, default 0" },
  },
  required: ["minutes_per_month", "per_minute_usd"],
  exampleQuery: {
    minutes_per_month: "5000",
    per_minute_usd: "0.15",
    platform_monthly_usd: "99",
    calls_resolved: "800",
    value_per_resolved_call_usd: "25",
  },
  outputSchema: { type: "object", properties: { call_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_resolved_call_usd: { type: ["number", "null"] }, roi_multiple: { type: ["number", "null"] }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd"] },
  outputExample: {
    call_cost_usd: 750,
    total_monthly_usd: 849,
    per_resolved_call_usd: 1.06,
    roi_multiple: 23.56,
    verdict: "optimize_prompts",
    money_note: "call agents: hundreds per month in minutes - long-winded prompts and missed handoffs are the cheap fix",
    headline: "optimize_prompts: 849.00 USD/month, 1.06 USD/resolved call, value 23.56x",
    action: "cut prompt padding and fix the transfer path so fewer calls run long before resolving",
  },
  validate(q) {
    const minutes_per_month = Number(q?.minutes_per_month);
    if (!Number.isFinite(minutes_per_month) || minutes_per_month < 1) return { ok: false, error: "MINUTES_PER_MONTH_INVALID (number >= 1)" };
    const per_minute_usd = Number(q.per_minute_usd);
    if (!Number.isFinite(per_minute_usd) || per_minute_usd <= 0) return { ok: false, error: "PER_MINUTE_USD_INVALID (positive number)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 0;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    const calls_resolved = q.calls_resolved !== undefined && q.calls_resolved !== "" ? Number(q.calls_resolved) : 0;
    if (!Number.isInteger(calls_resolved) || calls_resolved < 0) return { ok: false, error: "CALLS_RESOLVED_INVALID (integer >= 0)" };
    const value_per_resolved_call_usd = q.value_per_resolved_call_usd !== undefined && q.value_per_resolved_call_usd !== "" ? Number(q.value_per_resolved_call_usd) : 0;
    if (!Number.isFinite(value_per_resolved_call_usd) || value_per_resolved_call_usd < 0) return { ok: false, error: "VALUE_PER_RESOLVED_CALL_USD_INVALID (number >= 0)" };
    return { ok: true, value: { minutes_per_month, per_minute_usd, platform_monthly_usd, calls_resolved, value_per_resolved_call_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return callMinutesCost(w.value);
  },
};

export default callMinutesCostTool;
