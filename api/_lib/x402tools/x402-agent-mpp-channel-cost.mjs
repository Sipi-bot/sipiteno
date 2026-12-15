// x402-agent-mpp-channel-cost: Tempo MPP channel economics for agent sellers -
// does a payment channel beat per-call settlement at your volume? Open fee
// plus channel fee percent plus topups vs per-call percent, returning
// use_channel / use_per_call / either_healthy.

const round2 = (n) => Math.round(n * 100) / 100;
const round4 = (n) => Math.round(n * 10000) / 10000;

function mppChannelCost(v) {
  const monthly_volume_usd = round4(v.calls_monthly * v.per_call_price_usd);
  const per_call_fee_usd = round4(monthly_volume_usd * (v.per_call_fee_pct / 100));
  const channel_fee_usd = round4(monthly_volume_usd * (v.channel_fee_pct / 100));
  const channel_total_usd = round4(v.open_fee_usd + channel_fee_usd + v.topups_monthly * v.topup_fee_usd);
  const savings_usd = round4(Math.abs(per_call_fee_usd - channel_total_usd));
  let verdict;
  if (channel_total_usd < per_call_fee_usd * 0.7) verdict = "use_channel";
  else if (per_call_fee_usd < channel_total_usd * 0.7) verdict = "use_per_call";
  else verdict = "either_healthy";
  const copy = {
    use_channel: {
      money_note: "mpp: past a few hundred dollars of monthly volume the channel model pays for its open fee many times over - per-call percent is pure leakage",
      action: "open one channel, top up weekly, and route every paid call through it until volume drops below the per-call band again",
    },
    use_per_call: {
      money_note: "mpp: at low volume the channel open fee and topups cost more than they save - pay per call until volume justifies a channel",
      action: "stay on per-call settlement and re-check when monthly volume passes the break-even",
    },
    either_healthy: {
      money_note: "mpp: channel and per-call land within 30 percent of each other at this volume",
      action: "no action needed; re-check after the next volume step",
    },
  };
  const headline = `${verdict}: ${monthly_volume_usd.toFixed(4)} USD/month volume - channel ${channel_total_usd.toFixed(4)} vs per-call ${per_call_fee_usd.toFixed(4)} (savings ${savings_usd.toFixed(4)})`;
  return {
    monthly_volume_usd,
    per_call_fee_usd,
    channel_total_usd,
    savings_usd,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const mppChannelCostTool = {
  slug: "x402-agent-mpp-channel-cost",
  path: "/api/x402/x402-agent-mpp-channel-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent MPP Channel Cost",
  tags: ["agent-tools", "payments", "cost"],
  description:
    "x402-agent-mpp-channel-cost: does a Tempo MPP payment channel beat per-call settlement at your volume? Open fee plus channel fee percent plus topups vs per-call percent, returning use_channel / use_per_call / either_healthy. Params: calls_monthly=, per_call_price_usd= (required), per_call_fee_pct=. Deterministic math, no account, $0.002 on Base.",
  params: {
    calls_monthly: { description: "paid calls per month, required" },
    per_call_price_usd: { description: "your price per call USD, required" },
    per_call_fee_pct: { description: "per-call settlement fee percent, default 1.5" },
    channel_fee_pct: { description: "channel settlement fee percent, default 0.2" },
    open_fee_usd: { description: "one-time channel open fee USD, default 0.01" },
    topups_monthly: { description: "channel topups per month, default 2" },
    topup_fee_usd: { description: "fee per topup USD, default 0.005" },
  },
  required: ["calls_monthly", "per_call_price_usd"],
  exampleQuery: {
    calls_monthly: "10000",
    per_call_price_usd: "0.002",
  },
  outputSchema: { type: "object", properties: { monthly_volume_usd: { type: "number" }, per_call_fee_usd: { type: "number" }, channel_total_usd: { type: "number" }, savings_usd: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "monthly_volume_usd"] },
  outputExample: {
    monthly_volume_usd: 20,
    per_call_fee_usd: 0.3,
    channel_total_usd: 0.06,
    savings_usd: 0.24,
    verdict: "use_channel",
    money_note: "mpp: past a few hundred dollars of monthly volume the channel model pays for its open fee many times over - per-call percent is pure leakage",
    headline: "use_channel: 20.0000 USD/month volume - channel 0.0600 vs per-call 0.3000 (savings 0.2400)",
    action: "open one channel, top up weekly, and route every paid call through it until volume drops below the per-call band again",
  },
  validate(q) {
    const calls_monthly = Number(q?.calls_monthly);
    if (!Number.isFinite(calls_monthly) || calls_monthly < 1) return { ok: false, error: "CALLS_MONTHLY_INVALID (number >= 1)" };
    const per_call_price_usd = Number(q?.per_call_price_usd);
    if (!Number.isFinite(per_call_price_usd) || per_call_price_usd <= 0) return { ok: false, error: "PER_CALL_PRICE_USD_INVALID (positive number)" };
    const per_call_fee_pct = q.per_call_fee_pct !== undefined && q.per_call_fee_pct !== "" ? Number(q.per_call_fee_pct) : 1.5;
    if (!Number.isFinite(per_call_fee_pct) || per_call_fee_pct < 0 || per_call_fee_pct > 100) return { ok: false, error: "PER_CALL_FEE_PCT_INVALID (number 0-100)" };
    const channel_fee_pct = q.channel_fee_pct !== undefined && q.channel_fee_pct !== "" ? Number(q.channel_fee_pct) : 0.2;
    if (!Number.isFinite(channel_fee_pct) || channel_fee_pct < 0 || channel_fee_pct > 100) return { ok: false, error: "CHANNEL_FEE_PCT_INVALID (number 0-100)" };
    const open_fee_usd = q.open_fee_usd !== undefined && q.open_fee_usd !== "" ? Number(q.open_fee_usd) : 0.01;
    if (!Number.isFinite(open_fee_usd) || open_fee_usd < 0) return { ok: false, error: "OPEN_FEE_USD_INVALID (number >= 0)" };
    const topups_monthly = q.topups_monthly !== undefined && q.topups_monthly !== "" ? Number(q.topups_monthly) : 2;
    if (!Number.isInteger(topups_monthly) || topups_monthly < 0) return { ok: false, error: "TOPUPS_MONTHLY_INVALID (integer >= 0)" };
    const topup_fee_usd = q.topup_fee_usd !== undefined && q.topup_fee_usd !== "" ? Number(q.topup_fee_usd) : 0.005;
    if (!Number.isFinite(topup_fee_usd) || topup_fee_usd < 0) return { ok: false, error: "TOPUP_FEE_USD_INVALID (number >= 0)" };
    return { ok: true, value: { calls_monthly, per_call_price_usd, per_call_fee_pct, channel_fee_pct, open_fee_usd, topups_monthly, topup_fee_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return mppChannelCost(w.value);
  },
};

export default mppChannelCostTool;
