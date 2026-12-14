// x402-agent-email-campaign-cost: Mailchimp/Klaviyo-bill-shock analog for
// agentic economy - what does an agent outreach campaign cost per reply, and
// does the value math hold? Platform fee + per-send cost against reply value,
// with scale_campaign / tune_targeting / stop_sending verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function emailCampaignCost(v) {
  const sends_cost_usd = round2(v.sends_per_month * v.per_send_cost_usd);
  const total_campaign_cost_usd = round2(sends_cost_usd + v.platform_monthly_usd);
  const replies = round2((v.sends_per_month * v.reply_rate_pct) / 100);
  const cost_per_reply_usd = replies > 0 ? round2(total_campaign_cost_usd / replies) : null;
  const roi_multiple = replies > 0 ? round2(v.value_per_reply_usd / (total_campaign_cost_usd / replies)) : null;
  let verdict;
  if (roi_multiple === null) verdict = "stop_sending";
  else if (roi_multiple >= 3) verdict = "scale_campaign";
  else if (roi_multiple >= 1) verdict = "tune_targeting";
  else verdict = "stop_sending";
  const copy = {
    scale_campaign: {
      money_note: "campaign: each reply is worth many times its cost - volume is the constraint, not economics",
      action: "raise send volume and test a second list segment; the unit economics already work",
    },
    tune_targeting: {
      money_note: "campaign: replies roughly pay for the campaign but the margin is thin - targeting, not volume, is the lever",
      action: "cut the worst-performing half of the list and raise reply rate before spending more on sends",
    },
    stop_sending: {
      money_note: "campaign: replies cost more than they are worth - every send is negative expected value at this rate",
      action: "pause the campaign, fix reply rate (offer, from-line, targeting) before any further spend",
    },
  };
  const headline = roi_multiple === null
    ? `${verdict}: no replies at this rate - ${total_campaign_cost_usd.toFixed(2)} USD spent for zero return`
    : `${verdict}: ${cost_per_reply_usd.toFixed(2)} USD per reply, value ${roi_multiple.toFixed(2)}x the cost`;
  return {
    sends_cost_usd,
    total_campaign_cost_usd,
    replies,
    cost_per_reply_usd,
    roi_multiple,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const emailCampaignCostTool = {
  slug: "x402-agent-email-campaign-cost",
  path: "/api/x402/x402-agent-email-campaign-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Email Campaign Cost",
  tags: ["agent-tools", "growth", "cost"],
  description:
    "x402-agent-email-campaign-cost: what does an agent outreach campaign cost per reply? Sums platform fee + per-send cost, divides by replies from reply rate, and scores value per reply against cost, returning scale_campaign / tune_targeting / stop_sending with ROI multiple. Params: sends_per_month=, per_send_cost_usd=, value_per_reply_usd= (required), platform_monthly_usd=, reply_rate_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    sends_per_month: { description: "emails sent per month, required" },
    per_send_cost_usd: { description: "cost per send, required" },
    value_per_reply_usd: { description: "revenue value of one reply, required" },
    platform_monthly_usd: { description: "email platform monthly fee, default 0" },
    reply_rate_pct: { description: "reply rate percent 0-100, default 2" },
  },
  required: ["sends_per_month", "per_send_cost_usd", "value_per_reply_usd"],
  exampleQuery: {
    sends_per_month: "25000",
    per_send_cost_usd: "0.001",
    value_per_reply_usd: "120",
    platform_monthly_usd: "45",
    reply_rate_pct: "1.6",
  },
  outputSchema: { type: "object", properties: { sends_cost_usd: { type: "number" }, total_campaign_cost_usd: { type: "number" }, replies: { type: "number" }, cost_per_reply_usd: { type: ["number", "null"] }, roi_multiple: { type: ["number", "null"] }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_campaign_cost_usd", "roi_multiple"] },
  outputExample: {
    sends_cost_usd: 25,
    total_campaign_cost_usd: 70,
    replies: 400,
    cost_per_reply_usd: 0.18,
    roi_multiple: 685.71,
    verdict: "scale_campaign",
    money_note: "campaign: each reply is worth many times its cost - volume is the constraint, not economics",
    headline: "scale_campaign: 0.18 USD per reply, value 685.71x the cost",
    action: "raise send volume and test a second list segment; the unit economics already work",
  },
  validate(q) {
    const sends_per_month = Number(q?.sends_per_month);
    if (!Number.isInteger(sends_per_month) || sends_per_month < 1) return { ok: false, error: "SENDS_PER_MONTH_INVALID (integer >= 1)" };
    const per_send_cost_usd = Number(q.per_send_cost_usd);
    if (!Number.isFinite(per_send_cost_usd) || per_send_cost_usd <= 0) return { ok: false, error: "PER_SEND_COST_USD_INVALID (positive number)" };
    const value_per_reply_usd = Number(q.value_per_reply_usd);
    if (!Number.isFinite(value_per_reply_usd) || value_per_reply_usd < 0) return { ok: false, error: "VALUE_PER_REPLY_USD_INVALID (number >= 0)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 0;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    const reply_rate_pct = q.reply_rate_pct !== undefined && q.reply_rate_pct !== "" ? Number(q.reply_rate_pct) : 2;
    if (!Number.isFinite(reply_rate_pct) || reply_rate_pct < 0 || reply_rate_pct > 100) return { ok: false, error: "REPLY_RATE_PCT_INVALID (number 0-100)" };
    return { ok: true, value: { sends_per_month, per_send_cost_usd, value_per_reply_usd, platform_monthly_usd, reply_rate_pct } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return emailCampaignCost(w.value);
  },
};

export default emailCampaignCostTool;
