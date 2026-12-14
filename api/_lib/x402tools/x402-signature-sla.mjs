// x402-signature-sla: prices the cost of waiting for a signature — the
// DocuSign analog for agents. A deal that sits unsigned bleeds expected value
// every day: this tool compounds the weighted deal value against a daily
// decay rate, adds the cost of chasing, and returns the number that justifies
// escalating today instead of "following up next week". Verdicts:
// escalate_today / nudge_day_3 / still_in_window.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const round2 = (x) => Math.round(x * 100) / 100;

export function sigSlaVerdict({ days_waiting, value_loss_usd } = {}) {
  const days = Number(days_waiting) || 0;
  const loss = Number(value_loss_usd) || 0;
  if (days >= 7 || loss >= 500) return "escalate_today";
  if (days >= 3) return "nudge_day_3";
  return "still_in_window";
}

export function sigSlaCopy(v, verdict) {
  const copy = {
    escalate_today: {
      money_note: "signature sla: every unsigned day compounds against you and the chase is cheap by comparison - waiting one more week costs more than a dozen follow-ups",
      headline: `escalate_today: ${v.days_waiting} days unsigned has already burned ${v.value_loss_usd} of expected value - a human call today is the cheapest move on the board`,
      action: `escalate today: call the signer directly, set a 48h decision deadline, and loop in your executive sponsor if the deadline passes`,
    },
    nudge_day_3: {
      money_note: "signature sla: decay has started but the window is open - one sharp nudge now re-anchors urgency before the loss curve steepens",
      headline: `nudge_day_3: day ${v.days_waiting} of waiting, ${v.value_loss_usd} of expected value already decayed - send a value-restating nudge today`,
      action: "send a nudge that restates the outcome, not the reminder; name a specific reply-by day and attach the one-page summary",
    },
    still_in_window: {
      money_note: "signature sla: the deal is still inside the healthy window - chasing harder here costs more attention than the decay it prevents",
      headline: `still_in_window: ${v.days_waiting} day(s) waiting, decay so far only ${v.value_loss_usd} - let it breathe, schedule the follow-up`,
      action: "schedule the day-3 follow-up now and spend the wait tightening the proposal or the next deal instead of chasing",
    },
  };
  return copy[verdict];
}

export function sigSla({ deal_value_usd, days_waiting, close_probability_pct = 30, daily_decay_pct = 1, chase_cost_usd = 25 } = {}) {
  const value = Number(deal_value_usd);
  const days = Number(days_waiting);
  const prob = Number(close_probability_pct);
  const decay = Number(daily_decay_pct);
  const chase = Number(chase_cost_usd);

  const expected = value * (prob / 100);
  const decayed = round2(expected * (1 - decay / 100) ** days);
  const loss = round2(expected - decayed);
  const total = round2(loss + chase);

  const v = { deal_value_usd: value, days_waiting: days, close_probability_pct: prob, daily_decay_pct: decay, chase_cost_usd: chase, value_loss_usd: loss };
  const verdict = sigSlaVerdict({ days_waiting: days, value_loss_usd: loss });
  const copy = sigSlaCopy(v, verdict);
  return {
    decayed_value_usd: decayed,
    value_loss_usd: loss,
    total_delay_cost_usd: total,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
    verdict,
  };
}

// --- tool object ---

export const sigSlaTool = {
  slug: "x402-signature-sla",
  path: "/api/x402/x402-signature-sla",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Signature SLA Desk",
  tags: ["agent-tools", "sales", "deals", "urgency"],
  description:
    "x402 signature sla calculator: DocuSign analog for agents: what is waiting for a signature costing you? x402-signature-sla compounds your deal's expected value against daily decay while unsigned, adds chase cost, and returns decayed_value_usd, value_loss_usd, total_delay_cost_usd plus verdict: escalate_today, nudge_day_3, still_in_window. $0.002 on Base. Params: deal_value_usd=, days_waiting= (required); close_probability_pct=, daily_decay_pct=, chase_cost_usd= (optional).",
  params: {
    deal_value_usd: { description: "total deal value in USD, required, > 0" },
    days_waiting: { description: "whole days the signature has been pending, required, >= 0" },
    close_probability_pct: { description: "close probability in percent, 5-95, default 30" },
    daily_decay_pct: { description: "daily value decay while unsigned in percent, 0-10, default 1" },
    chase_cost_usd: { description: "cost of one chase action (call, nudge, escalation) in USD, >= 0, default 25" },
  },
  required: ["deal_value_usd", "days_waiting"],
  exampleQuery: {
    deal_value_usd: "8000",
    days_waiting: "4",
    close_probability_pct: "35",
    daily_decay_pct: "2",
    chase_cost_usd: "25",
  },
  outputSchema: {
    type: "object",
    properties: {
      decayed_value_usd: { type: "number" },
      value_loss_usd: { type: "number" },
      total_delay_cost_usd: { type: "number" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
      verdict: { type: "string" },
    },
    required: ["decayed_value_usd", "value_loss_usd", "total_delay_cost_usd", "money_note", "headline", "action", "verdict"],
  },
  outputExample: {
      "decayed_value_usd": 2582.63,
      "value_loss_usd": 217.37,
      "total_delay_cost_usd": 242.37,
      "money_note": "signature sla: decay has started but the window is open - one sharp nudge now re-anchors urgency before the loss curve steepens",
      "headline": "nudge_day_3: day 4 of waiting, 217.37 of expected value already decayed - send a value-restating nudge today",
      "action": "send a nudge that restates the outcome, not the reminder; name a specific reply-by day and attach the one-page summary",
      "verdict": "nudge_day_3"
    },
  validate(q) {
    if (q?.deal_value_usd === undefined || String(q.deal_value_usd).trim() === "") return { ok: false, error: "DEAL_VALUE_REQUIRED" };
    const deal_value_usd = Number(q.deal_value_usd);
    if (!Number.isFinite(deal_value_usd) || deal_value_usd <= 0) return { ok: false, error: "DEAL_VALUE_INVALID (want: positive number)" };
    if (q?.days_waiting === undefined || String(q.days_waiting).trim() === "") return { ok: false, error: "DAYS_WAITING_REQUIRED" };
    const days_waiting = Number(q.days_waiting);
    if (!Number.isInteger(days_waiting) || days_waiting < 0) return { ok: false, error: "DAYS_WAITING_INVALID (want: integer >= 0)" };
    let close_probability_pct = 30;
    if (q.close_probability_pct !== undefined && q.close_probability_pct !== "") {
      close_probability_pct = Number(q.close_probability_pct);
      if (!Number.isFinite(close_probability_pct) || close_probability_pct < 5 || close_probability_pct > 95) return { ok: false, error: "CLOSE_PROBABILITY_INVALID (want: number 5-95)" };
    }
    let daily_decay_pct = 1;
    if (q.daily_decay_pct !== undefined && q.daily_decay_pct !== "") {
      daily_decay_pct = Number(q.daily_decay_pct);
      if (!Number.isFinite(daily_decay_pct) || daily_decay_pct < 0 || daily_decay_pct > 10) return { ok: false, error: "DAILY_DECAY_INVALID (want: number 0-10)" };
    }
    let chase_cost_usd = 25;
    if (q.chase_cost_usd !== undefined && q.chase_cost_usd !== "") {
      chase_cost_usd = Number(q.chase_cost_usd);
      if (!Number.isFinite(chase_cost_usd) || chase_cost_usd < 0) return { ok: false, error: "CHASE_COST_INVALID (want: non-negative number)" };
    }
    return { ok: true, value: { deal_value_usd, days_waiting, close_probability_pct, daily_decay_pct, chase_cost_usd } };
  },
  async run(q) {
    const checked = this.validate(q);
    if (!checked.ok) return { error: checked.error };
    return sigSla(checked.value);
  },
};

export default sigSlaTool;
