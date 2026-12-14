// x402-notify-channel-cost: before an agent commits to a Twilio-style notify
// stack, price the channel mix - SMS at ~$0.0079 a send, email at fractions of
// a cent, push free - against monthly notification volume, then price the
// shift: what if the share of SMS that could become push did become push. One
// call answers "is this bill fine or should urgent-only SMS be the rule":
// channel_fine / shift_urgent_only / shift_to_push. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;
const r1 = (x) => Math.round(x * 10) / 10;

export function channelVerdict(saving_pct) {
  if (saving_pct >= 50) return "shift_to_push";
  if (saving_pct >= 15) return "shift_urgent_only";
  return "channel_fine";
}

export function notifyChannelCost({ notifications_per_month, sms_share_pct, sms_cost_usd, email_cost_usd, push_cost_usd, shift_to_push_pct } = {}) {
  const n = Number(notifications_per_month);
  const smsPct = Number(sms_share_pct);
  const smsCost = Number(sms_cost_usd) || 0;
  const emailCost = Number(email_cost_usd) || 0;
  const pushCost = Number(push_cost_usd) || 0;
  const shiftPct = Number(shift_to_push_pct);

  const sms_count = Math.round((n * smsPct) / 100);
  const other_count = n - sms_count;
  const avg_other = (emailCost + pushCost) / 2;

  const current_cost = r2(sms_count * smsCost + other_count * avg_other);
  const shifted = Math.round((sms_count * shiftPct) / 100);
  const new_cost = r2((sms_count - shifted) * smsCost + shifted * pushCost + other_count * avg_other);
  const saving = r2(current_cost - new_cost);
  const saving_pct = current_cost > 0 ? r1((saving / current_cost) * 100) : 0;
  const verdict = channelVerdict(saving_pct);

  const copy = {
    channel_fine: {
      money_note: "notify channel cost: the SMS slice of the mix is not eating a share of the bill worth restructuring - keep the channels as they are and re-run when volume or SMS share moves",
      headline: `channel_fine: ${current_cost.toFixed(2)} USD per month on ${n} notifications, a push shift would only save ${saving_pct}% - the mix is fine`,
      action: "keep the current channel mix; re-run after a volume jump or a Twilio-style rate change to check the SMS slice hasn't grown past fine",
    },
    shift_urgent_only: {
      money_note: "notify channel cost: the SMS bill is a visible slice of the mix - enough to matter, not enough to rip out - so cap SMS at the messages that genuinely need a phone",
      headline: `shift_urgent_only: moving ${shifted} of ${sms_count} SMS to push cuts the bill from ${current_cost.toFixed(2)} to ${new_cost.toFixed(2)} USD - ${saving_pct}% saved`,
      action: "restrict SMS to urgent-only sends (auth codes, critical alerts) and route the rest through push; re-run to confirm the saving lands",
    },
    shift_to_push: {
      money_note: "notify channel cost: the SMS slice dominates the bill - per-send SMS pricing is dead capital next to free push - so the share of SMS that can become push should become push",
      headline: `shift_to_push: moving ${shifted} of ${sms_count} SMS to push cuts the bill from ${current_cost.toFixed(2)} to ${new_cost.toFixed(2)} USD - ${saving_pct}% saved`,
      action: "make push the default channel and reserve SMS for what cannot reach a device any other way; the per-send saving scales with every notification added",
    },
  };

  return {
    sms_count,
    other_count,
    shifted,
    current_cost,
    new_cost,
    saving,
    saving_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const notifyChannelCostTool = {
  slug: "x402-notify-channel-cost",
  path: "/api/x402/x402-notify-channel-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Notify Channel Cost",
  tags: ["agent-tools", "microsaas-analog"],
  description:
    "x402 notify channel cost calculator: Before an agent commits to a Twilio-style notify stack, x402-notify-channel-cost prices the channel mix: SMS at per-send rates vs email and free push, then prices shifting SMS share to push. Returns current_cost, new_cost, saving_pct, channel_fine / shift_urgent_only / shift_to_push. Pure math, no network. $0.002 on Base. Params: notifications_per_month=, sms_share_pct=, shift_to_push_pct= (required), sms_cost_usd=, email_cost_usd=, push_cost_usd.",
  params: {
    notifications_per_month: { description: "monthly notification volume, required, integer >= 1" },
    sms_share_pct: { description: "share of notifications sent as SMS, required, 0-100" },
    shift_to_push_pct: { description: "share of SMS that could become push, required, 0-100" },
    sms_cost_usd: { description: "per-send SMS cost in USD, default 0.0079" },
    email_cost_usd: { description: "per-send email cost in USD, default 0.0008" },
    push_cost_usd: { description: "per-send push cost in USD, default 0" },
  },
  required: ["notifications_per_month", "sms_share_pct", "shift_to_push_pct"],
  exampleQuery: {
    notifications_per_month: "50000",
    sms_share_pct: "30",
    sms_cost_usd: "0.0079",
    email_cost_usd: "0.0008",
    push_cost_usd: "0",
    shift_to_push_pct: "80",
  },
  outputSchema: {
    type: "object",
    properties: {
      sms_count: { type: "number" },
      other_count: { type: "number" },
      shifted: { type: "number" },
      current_cost: { type: "number" },
      new_cost: { type: "number" },
      saving: { type: "number" },
      saving_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["sms_count", "other_count", "shifted", "current_cost", "new_cost", "saving", "saving_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
      "sms_count": 15000,
      "other_count": 35000,
      "shifted": 12000,
      "current_cost": 132.5,
      "new_cost": 37.7,
      "saving": 94.8,
      "saving_pct": 71.5,
      "verdict": "shift_to_push",
      "money_note": "notify channel cost: the SMS slice dominates the bill - per-send SMS pricing is dead capital next to free push - so the share of SMS that can become push should become push",
      "headline": "shift_to_push: moving 12000 of 15000 SMS to push cuts the bill from 132.50 to 37.70 USD - 71.5% saved",
      "action": "make push the default channel and reserve SMS for what cannot reach a device any other way; the per-send saving scales with every notification added"
    },
  validate(q) {
    if (q?.notifications_per_month === undefined || String(q.notifications_per_month).trim() === "") return { ok: false, error: "NOTIFICATIONS_PER_MONTH_REQUIRED" };
    const n = Number(q.notifications_per_month);
    if (!Number.isInteger(n) || n < 1) return { ok: false, error: "NOTIFICATIONS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q.sms_share_pct === undefined || String(q.sms_share_pct).trim() === "") return { ok: false, error: "SMS_SHARE_PCT_REQUIRED" };
    const smsPct = Number(q.sms_share_pct);
    if (!Number.isFinite(smsPct) || smsPct < 0 || smsPct > 100) return { ok: false, error: "SMS_SHARE_PCT_INVALID (NUMBER 0-100)" };
    if (q.shift_to_push_pct === undefined || String(q.shift_to_push_pct).trim() === "") return { ok: false, error: "SHIFT_TO_PUSH_PCT_REQUIRED" };
    const shiftPct = Number(q.shift_to_push_pct);
    if (!Number.isFinite(shiftPct) || shiftPct < 0 || shiftPct > 100) return { ok: false, error: "SHIFT_TO_PUSH_PCT_INVALID (NUMBER 0-100)" };
    const smsRaw = q.sms_cost_usd;
    if (smsRaw !== undefined && String(smsRaw).trim() !== "") {
      const smsCost = Number(smsRaw);
      if (!Number.isFinite(smsCost) || smsCost < 0) return { ok: false, error: "SMS_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const emailRaw = q.email_cost_usd;
    if (emailRaw !== undefined && String(emailRaw).trim() !== "") {
      const emailCost = Number(emailRaw);
      if (!Number.isFinite(emailCost) || emailCost < 0) return { ok: false, error: "EMAIL_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    const pushRaw = q.push_cost_usd;
    if (pushRaw !== undefined && String(pushRaw).trim() !== "") {
      const pushCost = Number(pushRaw);
      if (!Number.isFinite(pushCost) || pushCost < 0) return { ok: false, error: "PUSH_COST_USD_INVALID (NON-NEGATIVE NUMBER)" };
    }
    return { ok: true, value: {
      notifications_per_month: n,
      sms_share_pct: smsPct,
      shift_to_push_pct: shiftPct,
      sms_cost_usd: smsRaw === undefined || String(smsRaw).trim() === "" ? 0.0079 : Number(smsRaw),
      email_cost_usd: emailRaw === undefined || String(emailRaw).trim() === "" ? 0.0008 : Number(emailRaw),
      push_cost_usd: pushRaw === undefined || String(pushRaw).trim() === "" ? 0 : Number(pushRaw),
    } };
  },
  async run(v) {
    return notifyChannelCost(v);
  },
};

export default notifyChannelCostTool;
