// x402-meeting-cost: calendar SaaS analog - price a meeting before an agent
// books or accepts it: attendee hours at loaded rates, monthly recurrence,
// and a kill/trim/worth verdict. Deterministic math, no network.

const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;

export function meetingCost(v = {}) {
  const cost = v.attendees * v.avg_hourly_usd * (v.minutes / 60) * v.meeting_hourly_overhead_multiplier;
  const monthly = cost * (1 + v.recurring_per_month);
  const hours = v.attendees * (v.minutes / 60);
  let verdict;
  if (monthly > 5000) verdict = "kill_it";
  else if (monthly > 1000) verdict = "trim_it";
  else verdict = "worth_it";
  const copy = {
    kill_it: {
      money_note: "meeting cost: this recurring block burns over $5,000 a month of loaded human hours - the decision it makes is cheaper than the meeting about it",
      headline: `kill_it: ${round2(monthly)} USD/month for this meeting - cancel it and decide async`,
      action: "cancel the recurrence; replace with a written decision thread and only reconvene on a blocking question",
    },
    trim_it: {
      money_note: "meeting cost: this sits above $1,000/month of loaded hours - the agenda, not the topic, is what to cut",
      headline: `trim_it: ${round2(monthly)} USD/month - cut attendees and minutes before cutting the meeting`,
      action: "drop to decision-makers only, halve the default length, and make an agenda a precondition",
    },
    worth_it: {
      money_note: "meeting cost: this is cheap enough that the sync beats the async thread - keep it",
      headline: `worth_it: ${round2(cost)} USD per session, ${round2(monthly)} USD/month - the sync pays for itself`,
      action: "keep it; still end it early when the decision lands",
    },
  };
  return {
    verdict,
    cost_per_session_usd: round2(cost),
    monthly_cost_usd: round2(monthly),
    hours_consumed: round1(hours),
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const meetingCostTool = {
  slug: "x402-meeting-cost",
  path: "/api/x402/x402-meeting-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Meeting Cost",
  tags: ["agent-tools", "saas-ops"],
  description:
    "x402 meeting cost calculator: Before an agent books or accepts a meeting, price it. x402-meeting-cost totals attendee hours at loaded hourly rates with an overhead multiplier, adds recurrence, and returns cost per session, monthly burn and a kill_it / trim_it / worth_it verdict. Deterministic math, no account, $0.002 on Base. Params: attendees= (required, >=2), avg_hourly_usd=, minutes=, meeting_hourly_overhead_multiplier=, recurring_per_month=.",
  params: {
    attendees: { description: "meeting attendees, required, >=2" },
    avg_hourly_usd: { description: "average attendee hourly rate USD" },
    minutes: { description: "meeting length in minutes" },
    meeting_hourly_overhead_multiplier: { description: "overhead multiplier, default 1.4" },
    recurring_per_month: { description: "extra sessions per month, default 0" },
  },
  required: ["attendees", "avg_hourly_usd", "minutes"],
  exampleQuery: {
    attendees: "6",
    avg_hourly_usd: "110",
    minutes: "45",
    meeting_hourly_overhead_multiplier: "1.35",
    recurring_per_month: "4",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, cost_per_session_usd: { type: "number" }, monthly_cost_usd: { type: "number" }, "hours_consumed": { "type": "number" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "cost_per_session_usd", "monthly_cost_usd"] },
  outputExample: {
      "verdict": "trim_it",
      "cost_per_session_usd": 668.25,
      "monthly_cost_usd": 3341.25,
      "hours_consumed": 4.5,
      "money_note": "meeting cost: this sits above $1,000/month of loaded hours - the agenda, not the topic, is what to cut",
      "headline": "trim_it: 3341.25 USD/month - cut attendees and minutes before cutting the meeting",
      "action": "drop to decision-makers only, halve the default length, and make an agenda a precondition"
    },
  validate(q) {
    const attendees = Number(q?.attendees);
    if (!Number.isInteger(attendees) || attendees < 2) return { ok: false, error: "ATTENDEES_INVALID (integer >= 2)" };
    const avg_hourly_usd = Number(q.avg_hourly_usd);
    if (!Number.isFinite(avg_hourly_usd) || avg_hourly_usd <= 0) return { ok: false, error: "AVG_HOURLY_USD_INVALID (positive number)" };
    const minutes = Number(q.minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) return { ok: false, error: "MINUTES_INVALID (positive number)" };
    const mult = q.meeting_hourly_overhead_multiplier !== undefined && q.meeting_hourly_overhead_multiplier !== "" ? Number(q.meeting_hourly_overhead_multiplier) : 1.4;
    if (!Number.isFinite(mult) || mult <= 0) return { ok: false, error: "MULTIPLIER_INVALID (positive number)" };
    const recurring = q.recurring_per_month !== undefined && q.recurring_per_month !== "" ? Number(q.recurring_per_month) : 0;
    if (!Number.isInteger(recurring) || recurring < 0) return { ok: false, error: "RECURRING_INVALID (integer >= 0)" };
    return { ok: true, value: { attendees, avg_hourly_usd, minutes, meeting_hourly_overhead_multiplier: mult, recurring_per_month: recurring } };
  },
  async run(v) {
    return meetingCost(v);
  },
};

export default meetingCostTool;
