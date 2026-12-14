// x402-notification-priority: the Slack-inbox analog for agent traffic. Decides
// whether a notification should reach the human right now or wait: given the
// human's hourly rate, the cost of an interruption in minutes, an urgency
// score, the current backlog and optional money at stake, it computes the
// interruption cost in USD and a priority score, then rules:
// interrupt_now / batch_hourly / drop_or_digest.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

export function notifyGrade({ hourly_human_usd, interruption_minutes, urgency_score, events_backlog_count, money_involved_usd } = {}) {
  const hourly = Number(hourly_human_usd);
  const minutes = Number(interruption_minutes);
  const urgency = Number(urgency_score);
  const backlog = Number(events_backlog_count) || 0;
  const money = Number(money_involved_usd) || 0;

  const interruption_cost_usd = Math.round(hourly * (minutes / 60) * 100) / 100;
  const priority_score = Math.round(urgency * 10 + Math.min(30, backlog) + Math.min(40, money));

  let verdict;
  if (priority_score >= 80 || money >= 500) verdict = "interrupt_now";
  else if (priority_score >= 40) verdict = "batch_hourly";
  else verdict = "drop_or_digest";

  return { interruption_cost_usd, priority_score, verdict, money_usd: money };
}

export function notifyCopy(v, verdict) {
  const money = Number(v.money_involved_usd) || 0;
  const copy = {
    interrupt_now: {
      money_note:
        money >= 500
          ? `notification priority: $${money} is on the line, which alone clears the bar - paying for this interruption is cheaper than missing the move`
          : "notification priority: urgency plus backlog stack past the interrupt threshold - a focused minute now beats a collapsed context later",
      headline: "interrupt_now: ping the human - the numbers say the interruption pays for itself",
      action: "deliver immediately with the money figure or the urgency driver in the first line so the human can act in one read",
    },
    batch_hourly: {
      money_note:
        "notification priority: it matters but it does not bleed - interrupting for this trades a real focus cost for information that keeps until the next sweep",
      headline: "batch_hourly: hold for the next digest sweep - real signal, no need to break focus for it",
      action: "append to the hourly digest with the priority score attached so the human triages the batch, not the ping",
    },
    drop_or_digest: {
      money_note:
        "notification priority: low urgency, thin backlog contribution and no money at stake - the interruption costs more than the information is worth",
      headline: "drop_or_digest: file it quietly - nothing here justifies stealing the human's attention",
      action: "write it to the digest archive only; escalate later only if urgency, backlog or money cross their thresholds",
    },
  };
  return copy[verdict];
}

export function buildNotificationPriority(v) {
  const g = notifyGrade(v);
  const copy = notifyCopy(v, g.verdict);
  return {
    verdict: g.verdict,
    interruption_cost_usd: g.interruption_cost_usd,
    priority_score: g.priority_score,
    money_note: copy.money_note,
    headline: copy.headline,
    action: copy.action,
  };
}

// --- tool object ---

export const notificationPriorityTool = {
  slug: "x402-notification-priority",
  path: "/api/x402/x402-notification-priority",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Notification Priority Desk",
  tags: ["agent-tools", "attention", "notifications", "triage"],
  description:
    "x402 notification priority ranker: Agents ping humans constantly; most of it can wait. x402-notification-priority is the Slack-inbox analog for agent traffic: send hourly_human_usd, interruption_minutes, urgency_score (1-10), events_backlog_count and optional money_involved_usd, and it prices the interruption in USD, scores priority and rules: interrupt_now, batch_hourly, or drop_or_digest. Deterministic math, no account. $0.002 on Base.",
  params: {
    hourly_human_usd: { description: "the human's hourly rate in USD, required, > 0" },
    interruption_minutes: { description: "minutes of focus an interruption costs, required, > 0" },
    urgency_score: { description: "urgency of the notification, integer 1-10, required" },
    events_backlog_count: { description: "notifications already waiting in the backlog, integer >= 0, required" },
    money_involved_usd: { description: "USD at stake if the human misses this, optional, default 0" },
  },
  required: ["hourly_human_usd", "interruption_minutes", "urgency_score", "events_backlog_count"],
  exampleQuery: {
    hourly_human_usd: "85",
    interruption_minutes: "9",
    urgency_score: "7",
    events_backlog_count: "22",
    money_involved_usd: "450",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, interruption_cost_usd: { type: "number" }, priority_score: { type: "number" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "interruption_cost_usd", "priority_score", "money_note", "headline", "action"] },
  outputExample: {
      "verdict": "interrupt_now",
      "interruption_cost_usd": 12.75,
      "priority_score": 132,
      "money_note": "notification priority: urgency plus backlog stack past the interrupt threshold - a focused minute now beats a collapsed context later",
      "headline": "interrupt_now: ping the human - the numbers say the interruption pays for itself",
      "action": "deliver immediately with the money figure or the urgency driver in the first line so the human can act in one read"
    },
  validate(q) {
    if (q?.hourly_human_usd === undefined || String(q.hourly_human_usd).trim() === "") return { ok: false, error: "HOURLY_HUMAN_USD_REQUIRED" };
    const hourly = Number(q.hourly_human_usd);
    if (!Number.isFinite(hourly) || hourly <= 0) return { ok: false, error: "HOURLY_HUMAN_USD_INVALID (positive number)" };
    if (q?.interruption_minutes === undefined || String(q.interruption_minutes).trim() === "") return { ok: false, error: "INTERRUPTION_MINUTES_REQUIRED" };
    const minutes = Number(q.interruption_minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "INTERRUPTION_MINUTES_INVALID (positive number)" };
    if (q?.urgency_score === undefined || String(q.urgency_score).trim() === "") return { ok: false, error: "URGENCY_SCORE_REQUIRED" };
    const urgency = Number(q.urgency_score);
    if (!Number.isInteger(urgency) || urgency < 1 || urgency > 10) return { ok: false, error: "URGENCY_SCORE_INVALID (integer 1-10)" };
    if (q?.events_backlog_count === undefined || String(q.events_backlog_count).trim() === "") return { ok: false, error: "EVENTS_BACKLOG_COUNT_REQUIRED" };
    const backlog = Number(q.events_backlog_count);
    if (!Number.isInteger(backlog) || backlog < 0) return { ok: false, error: "EVENTS_BACKLOG_COUNT_INVALID (non-negative integer)" };
    const moneyRaw = q.money_involved_usd !== undefined && q.money_involved_usd !== "" ? q.money_involved_usd : 0;
    const money = Number(moneyRaw);
    if (!Number.isFinite(money) || money < 0) return { ok: false, error: "MONEY_INVOLVED_USD_INVALID (non-negative number)" };
    return { ok: true, value: { hourly_human_usd: hourly, interruption_minutes: minutes, urgency_score: urgency, events_backlog_count: backlog, money_involved_usd: money } };
  },
  async run(v) {
    return buildNotificationPriority(v);
  },
};

export default notificationPriorityTool;
