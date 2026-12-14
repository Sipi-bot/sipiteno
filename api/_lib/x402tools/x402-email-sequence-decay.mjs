// x402-email-sequence-decay: before an agent running evergreen email sequences
// (Mailchimp / ActiveCampaign style) keeps paying sends on a tired automation,
// price the decay. Open rate now vs 90 days ago gives the bleed pace; the pace
// times revenue per open sizes the monthly loss; redesign cost over that loss
// gives the payback window. One call answers "rotate the sequence or keep it":
// rotate_now / plan_rotation / healthy_sequence. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function emailVerdict(decay_pct_per_90d, payback_months) {
  if (decay_pct_per_90d < 2) return "healthy_sequence";
  if (payback_months === null || payback_months > 10) return "healthy_sequence";
  if (payback_months < 4) return "rotate_now";
  return "plan_rotation";
}

export function emailSequenceDecay({ list_size, open_rate_now_pct, open_rate_90d_ago_pct, sends_per_month, revenue_per_open_usd, redesign_cost_usd } = {}) {
  const list = Number(list_size);
  const now = Number(open_rate_now_pct);
  const ago = Number(open_rate_90d_ago_pct);
  const sends = Number(sends_per_month) || 8;
  const revPerOpen = Number(revenue_per_open_usd) || 0.35;
  const redesign = Number(redesign_cost_usd) || 1500;

  const decay_pct_per_90d = r2(ago - now);
  const decay_pct_per_month = r4(decay_pct_per_90d / 3);

  // months until the open rate erodes to the 5% deliverability floor
  let months_to_floor;
  if (decay_pct_per_month <= 0) months_to_floor = null;
  else if (now <= 5) months_to_floor = 0;
  else months_to_floor = r2((now - 5) / decay_pct_per_month);

  // opens the sequence delivered when it still performed (90d-ago pace)
  const opens_prior_monthly = r2((list * sends * ago) / 100);
  // monthly revenue bleed = decay pace * revenue per open * prior opens
  const lost_monthly_usd = decay_pct_per_month > 0 ? r2((decay_pct_per_month / 100) * revPerOpen * opens_prior_monthly) : 0;

  const redesign_payback_months = lost_monthly_usd > 0 ? r2(redesign / lost_monthly_usd) : null;
  const verdict = emailVerdict(decay_pct_per_90d, redesign_payback_months);

  const paybackTxt = redesign_payback_months === null ? "never at this pace" : `${redesign_payback_months.toFixed(2)} months`;
  const copy = {
    rotate_now: {
      money_note: "email sequence decay: the bleed outpaces the redesign cost in under four months - every week kept on the old sequence costs more than the fix itself, so rotate the copy now",
      headline: `rotate_now: open rate fell ${decay_pct_per_90d.toFixed(2)} pct in 90 days (${decay_pct_per_month.toFixed(4)} pct/month) - the sequence loses ${lost_monthly_usd.toFixed(2)} USD per month and a redesign pays back in ${paybackTxt}`,
      action: "rotate the sequence this month and re-run 90 days after launch with the fresh open rate; if decay still tops 2 pct per quarter, shorten the rotation cycle",
    },
    plan_rotation: {
      money_note: "email sequence decay: the sequence is bleeding revenue but the redesign payback sits between four and ten months - budget the refresh into the next planning cycle instead of emergency work",
      headline: `plan_rotation: open rate fell ${decay_pct_per_90d.toFixed(2)} pct in 90 days (${decay_pct_per_month.toFixed(4)} pct/month) - the sequence loses ${lost_monthly_usd.toFixed(2)} USD per month and a redesign pays back in ${paybackTxt}`,
      action: "queue a sequence redesign for the next budget cycle and re-run in 90 days; rotate earlier if the open rate drops another 3 pct or payback slips under four months",
    },
    healthy_sequence: {
      money_note: "email sequence decay: decay is under two points per quarter or the redesign never pays back inside ten months - the sequence still earns its sends, keep it live and watch the trend",
      headline: `healthy_sequence: open rate moved ${decay_pct_per_90d.toFixed(2)} pct in 90 days - monthly loss is ${lost_monthly_usd.toFixed(2)} USD and a redesign pays back in ${paybackTxt}, so the current sequence holds`,
      action: "keep the sequence live and re-run each quarter with the latest open rates; trigger a redesign review the moment decay crosses 2 pct per 90 days",
    },
  };

  return {
    decay_pct_per_90d,
    decay_pct_per_month,
    months_to_floor,
    lost_monthly_usd,
    redesign_payback_months,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const emailSequenceDecayTool = {
  slug: "x402-email-sequence-decay",
  path: "/api/x402/x402-email-sequence-decay",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Email Sequence Decay",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402-email-sequence-decay prices the decay of an aging email sequence and returns rotate_now / plan_rotation / healthy_sequence. Open rate now vs 90d ago sets the bleed pace; pace times revenue per open sizes the monthly loss; redesign cost over it gives payback months. Pure math, no network. $0.002 on Base. Params: list_size= (req), open_rate_now_pct= (req), open_rate_90d_ago_pct= (req), sends_per_month=, revenue_per_open_usd=, redesign_cost_usd=.",
  params: {
    list_size: { description: "subscribers on the sequence's list, required, integer >= 1" },
    open_rate_now_pct: { description: "current open rate in percent, required, 0-100" },
    open_rate_90d_ago_pct: { description: "open rate 90 days ago in percent, required, 0-100" },
    sends_per_month: { description: "sends the sequence makes per month, default 8" },
    revenue_per_open_usd: { description: "revenue attributed per open in USD, default 0.35" },
    redesign_cost_usd: { description: "one-off cost to redesign or rewrite the sequence in USD, default 1500" },
  },
  required: ["list_size", "open_rate_now_pct", "open_rate_90d_ago_pct"],
  exampleQuery: {
    list_size: "12000",
    open_rate_now_pct: "22",
    open_rate_90d_ago_pct: "34",
    sends_per_month: "8",
    revenue_per_open_usd: "0.35",
    redesign_cost_usd: "1500",
  },
  outputSchema: {
    type: "object",
    properties: {
      decay_pct_per_90d: { type: "number" },
      decay_pct_per_month: { type: "number" },
      months_to_floor: { type: ["number", "null"] },
      lost_monthly_usd: { type: "number" },
      redesign_payback_months: { type: ["number", "null"] },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["decay_pct_per_90d", "decay_pct_per_month", "months_to_floor", "lost_monthly_usd", "redesign_payback_months", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "decay_pct_per_90d": 12,
      "decay_pct_per_month": 4,
      "months_to_floor": 4.25,
      "lost_monthly_usd": 456.96,
      "redesign_payback_months": 3.28,
      "verdict": "rotate_now",
      "money_note": "email sequence decay: the bleed outpaces the redesign cost in under four months - every week kept on the old sequence costs more than the fix itself, so rotate the copy now",
      "headline": "rotate_now: open rate fell 12.00 pct in 90 days (4.0000 pct/month) - the sequence loses 456.96 USD per month and a redesign pays back in 3.28 months",
      "action": "rotate the sequence this month and re-run 90 days after launch with the fresh open rate; if decay still tops 2 pct per quarter, shorten the rotation cycle"
    },
  validate(q) {
    if (q?.list_size === undefined || String(q.list_size).trim() === "") return { ok: false, error: "LIST_SIZE_REQUIRED" };
    const list = Number(q.list_size);
    if (!Number.isInteger(list) || list < 1) return { ok: false, error: "LIST_SIZE_INVALID (INTEGER >= 1)" };
    if (q?.open_rate_now_pct === undefined || String(q.open_rate_now_pct).trim() === "") return { ok: false, error: "OPEN_RATE_NOW_PCT_REQUIRED" };
    const now = Number(q.open_rate_now_pct);
    if (!Number.isFinite(now) || now < 0 || now > 100) return { ok: false, error: "OPEN_RATE_NOW_PCT_INVALID (NUMBER 0-100)" };
    if (q?.open_rate_90d_ago_pct === undefined || String(q.open_rate_90d_ago_pct).trim() === "") return { ok: false, error: "OPEN_RATE_90D_AGO_PCT_REQUIRED" };
    const ago = Number(q.open_rate_90d_ago_pct);
    if (!Number.isFinite(ago) || ago < 0 || ago > 100) return { ok: false, error: "OPEN_RATE_90D_AGO_PCT_INVALID (NUMBER 0-100)" };
    const sendsRaw = q.sends_per_month;
    if (sendsRaw !== undefined && String(sendsRaw).trim() !== "") {
      const sends = Number(sendsRaw);
      if (!Number.isFinite(sends) || sends <= 0) return { ok: false, error: "SENDS_PER_MONTH_INVALID (POSITIVE NUMBER)" };
    }
    const revRaw = q.revenue_per_open_usd;
    if (revRaw !== undefined && String(revRaw).trim() !== "") {
      const rev = Number(revRaw);
      if (!Number.isFinite(rev) || rev < 0) return { ok: false, error: "REVENUE_PER_OPEN_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const redesignRaw = q.redesign_cost_usd;
    if (redesignRaw !== undefined && String(redesignRaw).trim() !== "") {
      const redesign = Number(redesignRaw);
      if (!Number.isFinite(redesign) || redesign < 0) return { ok: false, error: "REDESIGN_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      list_size: list,
      open_rate_now_pct: now,
      open_rate_90d_ago_pct: ago,
      sends_per_month: sendsRaw === undefined || String(sendsRaw).trim() === "" ? 8 : Number(sendsRaw),
      revenue_per_open_usd: revRaw === undefined || String(revRaw).trim() === "" ? 0.35 : Number(revRaw),
      redesign_cost_usd: redesignRaw === undefined || String(redesignRaw).trim() === "" ? 1500 : Number(redesignRaw),
    } };
  },
  async run(v) {
    return emailSequenceDecay(v);
  },
};

export default emailSequenceDecayTool;
