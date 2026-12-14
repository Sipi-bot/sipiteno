// x402-agent-sms-cost: Twilio-SMS-bill-shock analog for agentic economy -
// what does agent SMS traffic cost? Messages x segments x per-segment price
// plus platform fee with failed-delivery waste, returning trim_segments /
// switch_sender / sms_healthy verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function smsCost(v) {
  const message_cost_usd = round2(v.messages_per_month * v.segments_avg * v.price_per_segment_usd);
  const wasted_usd = round2(v.messages_per_month * (v.delivery_fail_pct / 100) * v.segments_avg * v.price_per_segment_usd);
  const total_monthly_usd = round2(message_cost_usd + v.platform_monthly_usd);
  const per_message_usd = round2(total_monthly_usd / v.messages_per_month);
  let verdict;
  if (total_monthly_usd > 500) verdict = "switch_sender";
  else if (v.segments_avg > 1.5) verdict = "trim_segments";
  else verdict = "sms_healthy";
  const copy = {
    switch_sender: {
      money_note: "sms: monthly spend passed five hundred - carrier pricing at this volume is a negotiation, not a list price",
      action: "move volume to a wholesale sender or direct carrier route and re-quote per segment",
    },
    trim_segments: {
      money_note: "sms: messages average more than 1.5 segments - templates are spilling into second segments you pay for",
      action: "shorten templates under 160 characters or per-language templates so most sends stay one segment",
    },
    sms_healthy: {
      money_note: "sms: cost per message is healthy at this volume and segment count",
      action: "no action needed; re-check when volume doubles",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month across ${v.messages_per_month} messages (${per_message_usd.toFixed(2)} USD/message, ${wasted_usd.toFixed(2)} lost to failed sends)`;
  return {
    message_cost_usd,
    wasted_usd,
    total_monthly_usd,
    per_message_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const smsCostTool = {
  slug: "x402-agent-sms-cost",
  path: "/api/x402/x402-agent-sms-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent SMS Cost",
  tags: ["agent-tools", "growth", "cost"],
  description:
    "x402-agent-sms-cost: what does agent SMS traffic cost? Messages x average segments x per-segment price plus platform fee, with failed-delivery waste and trim_segments / switch_sender / sms_healthy. Params: messages_per_month=, segments_avg= (required), price_per_segment_usd=, platform_monthly_usd=, delivery_fail_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    messages_per_month: { description: "SMS messages sent per month, required" },
    segments_avg: { description: "average segments per message, required" },
    price_per_segment_usd: { description: "price per segment, default 0.0079" },
    platform_monthly_usd: { description: "SMS platform monthly fee, default 20" },
    delivery_fail_pct: { description: "percent failed deliveries 0-100, default 8" },
  },
  required: ["messages_per_month", "segments_avg"],
  exampleQuery: {
    messages_per_month: "12000",
    segments_avg: "1.6",
    price_per_segment_usd: "0.0079",
    platform_monthly_usd: "20",
    delivery_fail_pct: "8",
  },
  outputSchema: { type: "object", properties: { message_cost_usd: { type: "number" }, wasted_usd: { type: "number" }, total_monthly_usd: { type: "number" }, per_message_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "per_message_usd"] },
  outputExample: {
    message_cost_usd: 151.68,
    wasted_usd: 12.13,
    total_monthly_usd: 171.68,
    per_message_usd: 0.01,
    verdict: "trim_segments",
    money_note: "sms: messages average more than 1.5 segments - templates are spilling into second segments you pay for",
    headline: "trim_segments: 171.68 USD/month across 12000 messages (0.01 USD/message, 12.13 lost to failed sends)",
    action: "shorten templates under 160 characters or per-language templates so most sends stay one segment",
  },
  validate(q) {
    const messages_per_month = Number(q?.messages_per_month);
    if (!Number.isInteger(messages_per_month) || messages_per_month < 1) return { ok: false, error: "MESSAGES_PER_MONTH_INVALID (integer >= 1)" };
    const segments_avg = Number(q.segments_avg);
    if (!Number.isFinite(segments_avg) || segments_avg <= 0) return { ok: false, error: "SEGMENTS_AVG_INVALID (positive number)" };
    const price_per_segment_usd = q.price_per_segment_usd !== undefined && q.price_per_segment_usd !== "" ? Number(q.price_per_segment_usd) : 0.0079;
    if (!Number.isFinite(price_per_segment_usd) || price_per_segment_usd <= 0) return { ok: false, error: "PRICE_PER_SEGMENT_USD_INVALID (positive number)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 20;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    const delivery_fail_pct = q.delivery_fail_pct !== undefined && q.delivery_fail_pct !== "" ? Number(q.delivery_fail_pct) : 8;
    if (!Number.isFinite(delivery_fail_pct) || delivery_fail_pct < 0 || delivery_fail_pct > 100) return { ok: false, error: "DELIVERY_FAIL_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { messages_per_month, segments_avg, price_per_segment_usd, platform_monthly_usd, delivery_fail_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return smsCost(w.value);
  },
};

export default smsCostTool;
