// x402-async-video-cost: Loom analog for the agentic economy - what replacing
// status meetings with async video actually saves per month. Prices the
// recurring meeting tax in payroll hours, prices the async alternative
// (record once + watch/rewatch overhead + tooling), and returns a
// go_async / hybrid_async / keep_meetings verdict. Pure math, no network.
// $0.002 USDC on Base. Preview at the -preview URL.

// --- pure helpers (unit-tested) ---

const r2 = (x) => Math.round(x * 100) / 100;

export function asyncVideoCost(v = {}) {
  const meetings = Number(v.meetings_per_month) || 0;
  const hours = Number(v.avg_meeting_hours) || 0;
  const attendees = Number(v.attendees) || 0;
  const rate = Number(v.hourly_rate_usd) || 0;
  const overhead = Number.isFinite(Number(v.async_overhead_pct)) ? Number(v.async_overhead_pct) : 25;
  const tool = Number.isFinite(Number(v.tool_cost_usd)) ? Number(v.tool_cost_usd) : 15;

  const meeting_cost_usd = r2(meetings * hours * attendees * rate);
  const async_base_usd = r2((meeting_cost_usd * overhead) / 100);
  const async_cost_usd = r2(async_base_usd + tool);
  const saved_usd = r2(meeting_cost_usd - async_cost_usd);
  const saved_pct = meeting_cost_usd > 0 ? r2((saved_usd / meeting_cost_usd) * 100) : 0;
  let verdict;
  if (saved_pct >= 50) verdict = "go_async";
  else if (saved_pct >= 20) verdict = "hybrid_async";
  else verdict = "keep_meetings";

  const copy = {
    go_async: {
      money_note: "async video cost: you are paying full payroll for people to sit and read agendas at each other - record once, watch at 1.5x, and the savings are a hire, not a nice-to-have",
      headline: `go_async: ${meetings.toLocaleString("en-US")} meetings/month burn ${meeting_cost_usd.toFixed(2)} USD in payroll - async video runs ${async_cost_usd.toFixed(2)} and saves ${saved_usd.toFixed(2)} USD/month (${saved_pct.toFixed(2)}%) - that is real payroll back`,
      action: "kill the recurring meeting this week - default to recorded updates with a written summary, keep live time only for decisions, and re-run the math with measured watch time after 30 days",
    },
    hybrid_async: {
      money_note: "async video cost: roughly two thirds of the meeting hour is status theater - move the updates to video and keep the live slot short, because the savings fund themselves but not everything asyncs",
      headline: `hybrid_async: ${meetings.toLocaleString("en-US")} meetings/month cost ${meeting_cost_usd.toFixed(2)} USD - moving the status half to async video saves ${saved_usd.toFixed(2)} USD/month (${saved_pct.toFixed(2)}%)`,
      action: "cut the meeting in half - status goes as a recorded video before the slot, live time is decisions and blockers only, and measure attendance drop before killing it fully",
    },
    keep_meetings: {
      money_note: "async video cost: the record-watch-rewatch overhead eats most of the payroll savings at this cadence - the meeting is not the bottleneck, so async here is motion, not progress",
      headline: `keep_meetings: async video saves only ${saved_usd.toFixed(2)} USD/month (${saved_pct.toFixed(2)}%) against ${meeting_cost_usd.toFixed(2)} USD of meeting payroll - the overhead cancels the win`,
      action: "keep the meeting but shrink it - tighten the agenda and headcount first; re-run the numbers only if the cadence or attendee count grows",
    },
  };

  return {
    meeting_cost_usd,
    async_cost_usd,
    saved_usd,
    saved_pct,
    verdict,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

// --- tool object ---

export const asyncVideoCostTool = {
  slug: "x402-async-video-cost",
  path: "/api/x402/x402-async-video-cost",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Async Video Cost",
  tags: ["agent-tools", "team-ops", "cost"],
  description:
    "x402-async-video-cost prices the status-meeting tax: what your recurring meetings cost in payroll hours and what replacing them with async video (record once, watch on your time) actually saves. Verdict go_async / hybrid_async / keep_meetings. Pure math, no network. $0.002 on Base. Params: meetings_per_month=, avg_meeting_hours=, attendees=, hourly_rate_usd= (all required), async_overhead_pct=, tool_cost_usd=.",
  params: {
    meetings_per_month: { description: "recurring meetings per month, required, integer >= 1" },
    avg_meeting_hours: { description: "average meeting length in hours, required, > 0" },
    attendees: { description: "average attendees per meeting, required, integer >= 2" },
    hourly_rate_usd: { description: "blended hourly cost per attendee in USD, required, > 0" },
    async_overhead_pct: { description: "record + watch + rewatch overhead vs meeting time in %, default 25" },
    tool_cost_usd: { description: "monthly async video tooling cost in USD, default 15" },
  },
  required: ["meetings_per_month", "avg_meeting_hours", "attendees", "hourly_rate_usd"],
  exampleQuery: {
    meetings_per_month: "60",
    avg_meeting_hours: "0.75",
    attendees: "6",
    hourly_rate_usd: "55",
    async_overhead_pct: "30",
  },
  outputSchema: {
    type: "object",
    properties: {
      meeting_cost_usd: { type: "number" },
      async_cost_usd: { type: "number" },
      saved_usd: { type: "number" },
      saved_pct: { type: "number" },
      verdict: { type: "string" },
      money_note: { type: "string" },
      headline: { type: "string" },
      action: { type: "string" },
    },
    required: ["meeting_cost_usd", "async_cost_usd", "saved_usd", "saved_pct", "verdict", "money_note", "headline", "action"],
  },
  outputExample: {
    "meeting_cost_usd": 14850,
    "async_cost_usd": 4470,
    "saved_usd": 10380,
    "saved_pct": 69.9,
    "verdict": "go_async",
    "money_note": "async video cost: you are paying full payroll for people to sit and read agendas at each other - record once, watch at 1.5x, and the savings are a hire, not a nice-to-have",
    "headline": "go_async: 60 meetings/month burn 14850.00 USD in payroll - async video runs 4470.00 and saves 10380.00 USD/month (69.90%) - that is real payroll back",
    "action": "kill the recurring meeting this week - default to recorded updates with a written summary, keep live time only for decisions, and re-run the math with measured watch time after 30 days",
  },
  validate(q) {
    if (q?.meetings_per_month === undefined || String(q.meetings_per_month).trim() === "") return { ok: false, error: "MEETINGS_PER_MONTH_REQUIRED" };
    const meetings = Number(q.meetings_per_month);
    if (!Number.isInteger(meetings) || meetings < 1) return { ok: false, error: "MEETINGS_PER_MONTH_INVALID (INTEGER >= 1)" };
    if (q?.avg_meeting_hours === undefined || String(q.avg_meeting_hours).trim() === "") return { ok: false, error: "AVG_MEETING_HOURS_REQUIRED" };
    const hours = Number(q.avg_meeting_hours);
    if (!Number.isFinite(hours) || hours <= 0) return { ok: false, error: "AVG_MEETING_HOURS_INVALID (POSITIVE NUMBER)" };
    if (q?.attendees === undefined || String(q.attendees).trim() === "") return { ok: false, error: "ATTENDEES_REQUIRED" };
    const attendees = Number(q.attendees);
    if (!Number.isInteger(attendees) || attendees < 2) return { ok: false, error: "ATTENDEES_INVALID (INTEGER >= 2)" };
    if (q?.hourly_rate_usd === undefined || String(q.hourly_rate_usd).trim() === "") return { ok: false, error: "HOURLY_RATE_USD_REQUIRED" };
    const rate = Number(q.hourly_rate_usd);
    if (!Number.isFinite(rate) || rate <= 0) return { ok: false, error: "HOURLY_RATE_USD_INVALID (POSITIVE NUMBER)" };
    const overheadRaw = q.async_overhead_pct;
    let overhead = 25;
    if (overheadRaw !== undefined && String(overheadRaw).trim() !== "") {
      overhead = Number(overheadRaw);
      if (!Number.isFinite(overhead) || overhead < 0 || overhead > 100) return { ok: false, error: "ASYNC_OVERHEAD_PCT_INVALID (NUMBER 0..100)" };
    }
    const toolRaw = q.tool_cost_usd;
    let tool = 15;
    if (toolRaw !== undefined && String(toolRaw).trim() !== "") {
      tool = Number(toolRaw);
      if (!Number.isFinite(tool) || tool < 0) return { ok: false, error: "TOOL_COST_USD_INVALID (NUMBER >= 0)" };
    }
    return { ok: true, value: {
      meetings_per_month: meetings,
      avg_meeting_hours: hours,
      attendees,
      hourly_rate_usd: rate,
      async_overhead_pct: overhead,
      tool_cost_usd: tool,
    } };
  },
  async run(v) {
    return asyncVideoCost(v);
  },
};

export default asyncVideoCostTool;
