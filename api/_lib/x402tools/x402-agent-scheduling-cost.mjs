// x402-agent-scheduling-cost: Calendly-bill-shock analog for agentic economy
// - what does agent-assisted meeting booking cost? Human scheduling minutes +
// platform fee against effective meeting value after no-shows, with
// scale_bookings / tune_flow / add_reminders verdict.

const round2 = (n) => Math.round(n * 100) / 100;

function schedulingCost(v) {
  const scheduling_hours = round2(v.meetings_per_month * (v.human_minutes / 60));
  const human_cost_usd = round2(scheduling_hours * v.hourly_rate_usd);
  const total_monthly_usd = round2(human_cost_usd + v.platform_monthly_usd);
  const no_shows = Math.round(v.meetings_per_month * (v.no_show_pct / 100));
  const effective_value_usd = round2((v.meetings_per_month - no_shows) * v.value_per_meeting_usd);
  const roi_multiple = round2(effective_value_usd / total_monthly_usd);
  let verdict;
  if (roi_multiple >= 3) verdict = "scale_bookings";
  else if (roi_multiple >= 1.5) verdict = "tune_flow";
  else verdict = "add_reminders";
  const copy = {
    scale_bookings: {
      money_note: "scheduling: each booked meeting is worth many times its scheduling cost - volume is the constraint, not economics",
      action: "raise booking volume (more inbound paths, agent-offered slots); the unit economics already work",
    },
    tune_flow: {
      money_note: "scheduling: meetings roughly pay for the flow but the margin is thin - no-shows and human back-and-forth are the levers",
      action: "cut human minutes with self-serve booking and attack no-shows before spending more on volume",
    },
    add_reminders: {
      money_note: "scheduling: no-shows eat the value - the cheapest fix is confirmation messages, not more meetings",
      action: "add automated reminders and a confirm step; re-score after the no-show rate drops",
    },
  };
  const headline = `${verdict}: ${total_monthly_usd.toFixed(2)} USD/month, ${roi_multiple.toFixed(2)}x value after ${no_shows} no-shows`;
  return {
    scheduling_hours,
    human_cost_usd,
    total_monthly_usd,
    no_shows,
    effective_value_usd,
    roi_multiple,
    verdict,
    money_note: copy[verdict].money_note,
    headline,
    action: copy[verdict].action,
  };
}

export const schedulingCostTool = {
  slug: "x402-agent-scheduling-cost",
  path: "/api/x402/x402-agent-scheduling-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Agent Scheduling Cost",
  tags: ["agent-tools", "ops", "cost"],
  description:
    "x402-agent-scheduling-cost: what does agent-assisted meeting booking cost? Human scheduling minutes x rate + platform fee, scored against meeting value after no-shows, returning scale_bookings / tune_flow / add_reminders with ROI multiple. Params: meetings_per_month=, value_per_meeting_usd= (required), platform_monthly_usd=, no_show_pct=, human_minutes=, hourly_rate_usd=. Deterministic math, no account, $0.002 on Base.",
  params: {
    meetings_per_month: { description: "meetings booked per month, required" },
    value_per_meeting_usd: { description: "revenue value of one held meeting, required" },
    platform_monthly_usd: { description: "scheduling tool monthly fee, default 12" },
    no_show_pct: { description: "no-show percent 0-100, default 15" },
    human_minutes: { description: "human minutes per booking, default 10" },
    hourly_rate_usd: { description: "scheduler hourly rate, default 40" },
  },
  required: ["meetings_per_month", "value_per_meeting_usd"],
  exampleQuery: {
    meetings_per_month: "60",
    value_per_meeting_usd: "250",
    platform_monthly_usd: "12",
    no_show_pct: "15",
    human_minutes: "10",
    hourly_rate_usd: "40",
  },
  outputSchema: { type: "object", properties: { scheduling_hours: { type: "number" }, human_cost_usd: { type: "number" }, total_monthly_usd: { type: "number" }, no_shows: { type: "number" }, effective_value_usd: { type: "number" }, roi_multiple: { type: "number" }, verdict: { type: "string" }, money_note: { type: "string" }, headline: { type: "string" }, action: { type: "string" } }, required: ["verdict", "total_monthly_usd", "roi_multiple"] },
  outputExample: {
    scheduling_hours: 10,
    human_cost_usd: 400,
    total_monthly_usd: 412,
    no_shows: 9,
    effective_value_usd: 12750,
    roi_multiple: 30.95,
    verdict: "scale_bookings",
    money_note: "scheduling: each booked meeting is worth many times its scheduling cost - volume is the constraint, not economics",
    headline: "scale_bookings: 412.00 USD/month, 30.95x value after 9 no-shows",
    action: "raise booking volume (more inbound paths, agent-offered slots); the unit economics already work",
  },
  validate(q) {
    const meetings_per_month = Number(q?.meetings_per_month);
    if (!Number.isInteger(meetings_per_month) || meetings_per_month < 1) return { ok: false, error: "MEETINGS_PER_MONTH_INVALID (integer >= 1)" };
    const value_per_meeting_usd = Number(q.value_per_meeting_usd);
    if (!Number.isFinite(value_per_meeting_usd) || value_per_meeting_usd < 0) return { ok: false, error: "VALUE_PER_MEETING_USD_INVALID (number >= 0)" };
    const platform_monthly_usd = q.platform_monthly_usd !== undefined && q.platform_monthly_usd !== "" ? Number(q.platform_monthly_usd) : 12;
    if (!Number.isFinite(platform_monthly_usd) || platform_monthly_usd < 0) return { ok: false, error: "PLATFORM_MONTHLY_USD_INVALID (number >= 0)" };
    const no_show_pct = q.no_show_pct !== undefined && q.no_show_pct !== "" ? Number(q.no_show_pct) : 15;
    if (!Number.isFinite(no_show_pct) || no_show_pct < 0 || no_show_pct > 100) return { ok: false, error: "NO_SHOW_PCT_INVALID (number 0-100)" };
    const human_minutes = q.human_minutes !== undefined && q.human_minutes !== "" ? Number(q.human_minutes) : 10;
    if (!Number.isFinite(human_minutes) || human_minutes < 0) return { ok: false, error: "HUMAN_MINUTES_INVALID (number >= 0)" };
    const hourly_rate_usd = q.hourly_rate_usd !== undefined && q.hourly_rate_usd !== "" ? Number(q.hourly_rate_usd) : 40;
    if (!Number.isFinite(hourly_rate_usd) || hourly_rate_usd <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (positive number)" };
    return { ok: true, value: { meetings_per_month, value_per_meeting_usd, platform_monthly_usd, no_show_pct, human_minutes, hourly_rate_usd } };
  },
  run(v) {
    const w = this.validate(v);
    if (!w.ok) throw new Error(w.error);
    return schedulingCost(w.value);
  },
};

export default schedulingCostTool;
